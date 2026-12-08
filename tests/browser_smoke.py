"""Optional browser regression suite. Install Playwright, then run this file."""
import http.server, os, pathlib, re, threading
from playwright.sync_api import sync_playwright, expect

class Quiet(http.server.SimpleHTTPRequestHandler):
    release = None
    def log_message(self, *args): pass
    def do_GET(self):
        if self.release and self.path.split('?')[0].endswith('/src/js/version.js'):
            payload = f"globalThis.HIIT_VERSION = '{self.release}';".encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        return super().do_GET()

site = pathlib.Path(__file__).resolve().parents[1]
base_version = re.search(r"\d+\.\d+\.\d+", (site/'src/js/version.js').read_text()).group()
major,minor,patch = base_version.split('.')
next_version = f'{major}.{minor}.{int(patch)+1}'
handler = lambda *args, **kwargs: Quiet(*args, directory=site.parent, **kwargs)
with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        options = {'executable_path': os.environ['CHROMIUM_PATH']} if 'CHROMIUM_PATH' in os.environ else {}
        browser = p.chromium.launch(args=['--no-sandbox'], **options)
        context = browser.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
        context.add_init_script("""
        const session = new EventTarget();
        session.type = 'auto';
        session.state = 'active';
        Object.defineProperty(navigator, 'audioSession', {value: session, configurable: true});
        window.mockAudioSession = session;
        window.played = [];
        window.cueClips = {};
        window.cueMarks = {};
        window.cueEvents = [];
        window.markAudio = bytes => {
          let mark = 2166136261;
          for (const octet of new Uint8Array(bytes)) mark = Math.imul(mark ^ octet, 16777619);
          return mark >>> 0;
        };
        const marks = new WeakMap();
        const decode = BaseAudioContext.prototype.decodeAudioData;
        BaseAudioContext.prototype.decodeAudioData = function(bytes, onSuccess, onFailure) {
          const mark = markAudio(bytes);
          const setMark = decoded => { marks.set(decoded, mark); return decoded; };
          return decode.call(this, bytes, decoded => {
            setMark(decoded);
            onSuccess?.(decoded);
          }, onFailure ?? (()=>{})).then(setMark);
        };
        const original = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function(...args) {
          if (this.buffer?.duration > 0.08) {
            window.played.push(this.buffer.duration);
            window.cueEvents.push([marks.get(this.buffer), document.querySelector('#hero').dataset.phase]);
          }
          return original.apply(this,args);
        };
        """)
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.goto(f'http://127.0.0.1:{server.server_port}/{site.name}/')
        expect(page.locator('#offline')).to_have_text('離線資源已備妥')
        page.wait_for_function('navigator.serviceWorker.controller !== null')
        expect(page.locator('#total')).to_have_text('09:50')
        expect(page.locator('#activeTemplate')).to_be_hidden()
        for width,height in [(320,568),(390,844),(844,390),(768,1024),(1024,768)]:
            page.set_viewport_size({'width':width,'height':height})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            expect(page.locator('#primary')).to_be_visible()
        page.set_viewport_size({'width':390,'height':844})
        page.locator('#open').click()
        for key,value in {'ready':3,'work':3,'rest':2,'reps':2,'sets':1,'between':0,'cool':2}.items():
            field=page.locator('#setting-'+key);field.fill(str(value));field.press('Tab')
        page.locator('#templateName').fill('短測試')
        page.locator('#saveTemplate').click()
        expect(page.locator('#templateNotice')).to_contain_text('已儲存')
        page.locator('#close').click()
        expect(page.locator('#total')).to_have_text('00:13')
        context.set_offline(True)
        page.reload()
        expect(page.locator('#offline')).to_have_text('離線資源已備妥')
        expect(page.locator('#total')).to_have_text('00:13')
        page.locator('#open').click()
        clip_durations = page.evaluate("""async () => {
          const ctx = new OfflineAudioContext(1, 1, 44100);
          for (const style of ['male','female']) for (const cue of ['one','two','three','four','five','go','rest','completed']) {
            const r = await fetch('./sounds/'+(style === 'female' ? 'female/' : '')+cue+'.mp3');
            if (!r.ok) throw new Error('Missing offline '+cue);
            const bytes = await r.arrayBuffer();
            (cueMarks[style] ??= {})[cue] = markAudio(bytes);
            const clip = await ctx.decodeAudioData(bytes);
            const pcm = clip.getChannelData(0);
            let peak = 0, squares = 0;
            for (const x of pcm) { peak = Math.max(peak, Math.abs(x)); squares += x*x; }
            const rms = Math.sqrt(squares/pcm.length);
            if (peak > 0.95 || rms < 0.12 || rms > 0.25 || clip.duration >= (cue === "completed" ? 1.4 : 1))
              throw new Error('Unexpected cue level '+cue+': peak '+peak+', RMS '+rms);
            (cueClips[style] ??= {})[cue] = clip.duration;
          }
          return cueClips;
        }""")
        expect(page.locator('#templates option').last).to_have_text('短測試')
        expect(page.locator('#voiceStyle')).to_have_value('female')
        page.locator('#sample').click()
        expect(page.locator('#audioNotice')).to_have_text('正在播放 Five')
        page.wait_for_function('played.length === 1')
        assert page.evaluate('Math.abs(played[0]-cueClips.female.five)<0.002')
        page.locator('#close').click()
        page.locator('#primary').click()
        page.wait_for_function('played.length === 2')
        page.locator('#primary').click()
        expect(page.locator('#mode')).to_have_text('已暫停')
        paused=page.locator('#digits').text_content()
        page.wait_for_timeout(1100)
        expect(page.locator('#digits')).to_have_text(paused)
        assert page.evaluate('played.length')==2
        page.locator('#primary').click()
        page.wait_for_timeout(150)
        assert page.evaluate('played.length')==2
        page.locator('#skip').click()
        expect(page.locator('#phase')).to_have_text('鍛鍊')
        page.wait_for_function('played.length === 3')
        page.locator('#reset').click()
        expect(page.locator('#mode')).to_have_text('待開始')
        expect(page.locator('#digits')).to_have_text('00:03')
        page.locator('#primary').click()
        page.locator('#primary').click()
        expect(page.locator('#mode')).to_have_text('已暫停')
        page.locator('#open').click()
        expect(page.locator('#setting-ready')).to_be_disabled()
        expect(page.locator('#saveTemplate')).to_be_disabled()
        expect(page.locator('#updateTemplate')).to_be_disabled()
        page.once('dialog', lambda box: box.dismiss())
        page.locator('#unlock-edit').click()
        expect(page.locator('#setting-ready')).to_be_disabled()
        page.once('dialog', lambda box: box.accept())
        page.locator('#unlock-edit').click()
        expect(page.locator('#setting-ready')).to_be_enabled()
        expect(page.locator('#saveTemplate')).to_be_enabled()
        expect(page.locator('#unlock-edit')).to_be_hidden()
        field=page.locator('#setting-ready');field.fill('4');field.press('Tab')
        page.locator('#templateName').fill('解鎖後建立')
        page.locator('#saveTemplate').click()
        expect(page.locator('#templateNotice')).to_contain_text('已儲存')
        page.locator('#close').click()
        expect(page.locator('#digits')).to_have_text('00:04')
        assert page.evaluate("mockAudioSession.type") == 'ambient'
        page.evaluate("mockAudioSession.state = 'interrupted'")
        before = page.evaluate('played.length')
        page.locator('#primary').click()
        expect(page.locator('#recover-audio')).to_be_visible()
        assert page.evaluate('played.length') == before
        page.evaluate("""mockAudioSession.state = 'active';
                         mockAudioSession.dispatchEvent(new Event('statechange'));""")
        expect(page.locator('#recover-audio')).to_be_hidden()
        page.wait_for_function('n => played.length > n', arg=before)
        page.locator('#reset').click()
        # Real offline playback through two rounds, including natural rest -> work.
        # Identify the actual compressed asset chosen, not just a similar clip length.
        for style in ('female', 'male'):
            page.locator('#open').click()
            for key,value in {'ready':1,'work':2,'rest':5,'cool':5}.items():
                field=page.locator('#setting-'+key);field.fill(str(value));field.press('Tab')
            page.locator('#voiceStyle').select_option(style)
            page.locator('#close').click()
            page.evaluate('cueEvents.length = 0')
            page.locator('#primary').click()
            events = page.wait_for_function("""style => {
              const {go,rest,completed} = cueMarks[style];
              const transitions = cueEvents.filter(([mark])=>mark === go || mark === rest || mark === completed);
              return transitions.length >= 5 && transitions.map(([mark,phase])=>[mark === go ? 'go' : mark === rest ? 'rest' : 'completed',phase]);
            }""", arg=style, timeout=23000).json_value()
            assert events == [['go','work'],['rest','rest'],['go','work'],['rest','cool'],['completed','done']], (style, events)
            # All five countdown numbers, including One, were actually played during REST.
            recognized = page.evaluate("""style => {
              return ['five','four','three','two','one'].every(name =>
                cueEvents.some(([mark,phase])=>phase === 'rest' && mark === cueMarks[style][name]));
            }""", style)
            assert recognized, style
            cool_countdown = page.evaluate("""style => {
              const names = ['five','four','three','two','one'];
              const bank = cueMarks[style];
              return cueEvents.filter(([mark,phase])=>phase === 'cool' && names.some(n=>bank[n]===mark))
                              .map(([mark])=>names.find(n=>bank[n]===mark));
            }""", style)
            assert cool_countdown == ['five','four','three','two','one'], (style,cool_countdown)
            page.locator('#reset').click()
        page.locator('#open').click()
        page.locator('#voiceStyle').select_option('female')
        page.locator('#close').click()
        expect(page.locator('#appVersion')).to_have_text('目前版本 v'+base_version)
        page.locator('#update').click()
        expect(page.locator('#updateStatus')).to_contain_text('目前離線')
        context.set_offline(False)
        Quiet.release = next_version
        page.locator('#update').click()
        expect(page.locator('#update')).to_have_text('更新至 v'+next_version, timeout=14000)
        expect(page.locator('#appVersion')).to_have_text('目前版本 v'+base_version)
        page.locator('#primary').click()
        expect(page.locator('#update')).to_be_disabled()
        page.locator('#reset').click()
        expect(page.locator('#appVersion')).to_have_text('目前版本 v'+base_version)
        page.locator('#update').click()
        expect(page.locator('#appVersion')).to_have_text('目前版本 v'+next_version, timeout=14000)
        context.set_offline(True)
        page.reload()
        expect(page.locator('#appVersion')).to_have_text('目前版本 v'+next_version)
        page.locator('#open').click()
        expect(page.locator('#templates option').last).to_have_text('解鎖後建立')
        page.locator('#close').click()
        # Language is independent of template data and stays editable in a paused workout.
        expect(page.locator('html')).to_have_attribute('lang','zh-Hant')
        page.locator('#primary').click()
        page.locator('#primary').click()
        page.locator('#open').click()
        expect(page.locator('#language')).to_have_value('zh-Hant')
        expect(page.locator('#setting-ready')).to_be_disabled()
        page.locator('#language').select_option('en')
        expect(page.locator('html')).to_have_attribute('lang','en')
        expect(page.locator('#settingsTitle')).to_have_text('Workout settings')
        expect(page.locator('#mode')).to_have_text('Paused')
        expect(page.locator('#voiceStyle option').last).to_have_text('Male')
        page.locator('#voiceStyle').select_option('male')
        expect(page.locator('#setting-ready')).to_be_disabled()
        page.locator('#language').select_option('ja')
        expect(page.locator('html')).to_have_attribute('lang','ja')
        expect(page.locator('#settingsTitle')).to_have_text('トレーニング設定')
        expect(page.locator('#mode')).to_have_text('一時停止中')
        expect(page.locator('#voiceStyle option').last).to_have_text('男性')
        page.locator('#sample').click()
        expect(page.locator('#audioNotice')).to_have_text('Five を再生中')
        sample_duration = page.evaluate('played.at(-1)')
        assert abs(sample_duration - clip_durations['male']['five']) < 0.002
        assert abs(sample_duration - clip_durations['female']['five']) > 0.002
        page.locator('#close').click()
        page.reload()
        expect(page.locator('html')).to_have_attribute('lang','ja')
        expect(page.locator('#offline')).to_have_text('オフラインで利用できます')
        page.locator('#open').click()
        expect(page.locator('#templates option').last).to_have_text('解鎖後建立')
        expect(page.locator('#voiceStyle')).to_have_value('male')
        page.locator('#language').select_option('zh-Hant')
        expect(page.locator('#voiceStyle')).to_have_value('male')
        expect(page.locator('#settingsTitle')).to_have_text('訓練設定')
        page.locator('#close').click()
        # An actual workout log survives an offline update/reload and fits a narrow screen.
        page.set_viewport_size({'width':320,'height':568})
        page.locator('#openStats').click()
        expect(page.locator('#monthStats')).to_be_visible()
        expect(page.locator('#statsWeekdays th')).to_have_count(8)
        expect(page.locator('#statsCalendar td[aria-current=date]')).to_have_count(1)
        expect(page.locator('#statsCalendar td.active')).to_have_count(1)
        assert page.evaluate("""() => {
          const d = document.querySelector('#monthStats');
          return d.scrollWidth <= d.clientWidth;
        }""")
        assert page.evaluate("""() => {
          const j = JSON.parse(localStorage.getItem('hiit-timer:monthly-work:v1'));
          return j.days.reduce((n,d)=>n+d,0) >= 8000;
        }""") # two two-round timed workouts in the previous regression above
        expect(page.locator('#statsTotal')).not_to_have_text('0秒')
        page.locator('#closeStats').click()
        page.locator('#open').click()
        page.locator('#language').select_option('ja')
        page.locator('#close').click()
        page.locator('#openStats').click()
        expect(page.locator('#monthStatsTitle')).to_have_text('今月の記録')
        expect(page.locator('#statsWeekdays th').last.locator('span').last).to_have_text('週平均')
        page.locator('#closeStats').click()
        # Edit the loaded template offline without entering a name or creating a copy.
        page.locator('#open').click()
        page.locator('#language').select_option('zh-Hant')
        page.locator('#templates').select_option(label='短測試')
        expect(page.locator('#updateTemplate')).to_be_disabled()
        page.locator('#loadTemplate').click()
        expect(page.locator('#updateTemplate')).to_be_enabled()
        expect(page.locator('#setting-rest')).to_have_value('2')
        page.locator('#close').click()
        page.locator('#open').click()
        expect(page.locator('#templates option:checked')).to_have_text('短測試')
        expect(page.locator('#activeTemplate')).to_have_text('短測試')
        page.locator('#setting-rest').fill('10')
        page.locator('#setting-rest').press('Tab')
        expect(page.locator('#activeTemplate')).to_have_text('短測試（未儲存）')
        page.locator('#templates').select_option(label='解鎖後建立')
        expect(page.locator('#activeTemplate')).to_have_text('短測試（未儲存）')
        expect(page.locator('#updateTemplate')).to_be_disabled()
        page.locator('#templates').select_option(label='短測試')
        expect(page.locator('#updateTemplate')).to_be_enabled()
        expect(page.locator('#templateName')).to_have_value('')
        page.locator('#updateTemplate').click()
        expect(page.locator('#templateNotice')).to_have_text('已更新「短測試」。')
        expect(page.locator('#activeTemplate')).to_have_text('短測試')
        expect(page.locator('#templates option')).to_have_count(3)
        page.reload()
        expect(page.locator('#offline')).to_have_text('離線資源已備妥')
        expect(page.locator('#activeTemplate')).to_have_text('短測試')
        # It sits above the phase label; the page still fits at 320px.
        assert page.evaluate("""() => {
          const name = document.querySelector('#activeTemplate').getBoundingClientRect();
          const phase = document.querySelector('#phase').getBoundingClientRect();
          return name.bottom <= phase.top && document.documentElement.scrollWidth <= innerWidth;
        }""")
        # Migrate v1.7 and earlier when parameters uniquely identify a saved template.
        page.evaluate("""() => {
          const key = 'hiit-timer:preferences:v1', prefs = JSON.parse(localStorage.getItem(key));
          delete prefs.loadedTemplate; localStorage.setItem(key, JSON.stringify(prefs));
        }""")
        page.reload()
        expect(page.locator('#activeTemplate')).to_have_text('短測試')
        page.locator('#open').click()
        page.locator('#templates').select_option(label='解鎖後建立')
        page.locator('#loadTemplate').click()
        expect(page.locator('#setting-rest')).to_have_value('2')
        page.locator('#templates').select_option(label='短測試')
        page.locator('#loadTemplate').click()
        expect(page.locator('#setting-rest')).to_have_value('10')
        page.once('dialog', lambda box: box.dismiss())
        page.locator('#deleteTemplate').click()
        expect(page.locator('#templates option')).to_have_count(3)
        page.locator('#close').click()
        # Remove the active template, and ensure the name does not reappear after offline restart.
        page.locator('#open').click()
        page.once('dialog', lambda box: box.accept())
        page.locator('#deleteTemplate').click()
        page.locator('#close').click()
        expect(page.locator('#activeTemplate')).to_be_hidden()
        page.reload()
        expect(page.locator('#activeTemplate')).to_be_hidden()
        # Both current-phase background and next-phase accent distinguish the two rests.
        page.locator('#open').click()
        for key,value in {'ready':0,'work':10,'rest':10,'reps':2,'sets':2,'between':10}.items():
            f=page.locator('#setting-'+key);f.fill(str(value));f.press('Tab')
        page.locator('#close').click()
        page.locator('#primary').click()
        expect(page.locator('#nextCard')).to_have_css('border-left-color','rgb(255, 130, 122)')
        page.locator('#skip').click()
        expect(page.locator('#hero')).to_have_css('background-color','rgb(255, 130, 122)')
        page.locator('#skip').click()
        expect(page.locator('#nextCard')).to_have_css('border-left-color','rgb(200, 167, 255)')
        page.locator('#skip').click()
        expect(page.locator('#hero')).to_have_css('background-color','rgb(200, 167, 255)')
        page.locator('#reset').click()
        assert not errors,errors
        print('PASS: project subpath, five viewports, templates, offline app + audio, play/pause/resume, skip, reset, no duplicate cue')
        browser.close()
    server.shutdown()
