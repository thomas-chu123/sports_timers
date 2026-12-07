import './version.js';
import{Timer,Countdown,BoundaryCues,bounds,clock,normalize}from './timer.mjs';
const $=id=>document.getElementById(id);
const appVersion='v'+globalThis.HIIT_VERSION;
$('appVersion').textContent='目前版本 '+appVersion;
const prefKey='hiit-timer:preferences:v1',templateKey='hiit-timer:templates:v1';
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f;}catch{return f;}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true;}catch{return false;}};
const label={ready:'準備',work:'鍛鍊',rest:'休息',between:'循環間休息',cool:'冷卻'};
const longLabel={ready:'準備時間',work:'鍛鍊時間',rest:'休息時間',reps:'每循環週期',sets:'循環次數',between:'循環間休息',cool:'冷卻時間'};
const old=read(prefKey,{});let config=normalize(old?.config),voice=old?.voice!==false,volume=Number.isFinite(old?.volume)?Math.max(0,Math.min(100,old.volume)):85;
let templates=read(templateKey,[]);templates=Array.isArray(templates)?templates.filter(x=>typeof x?.name==='string'&&x.config).slice(0,30):[];
const timer=new Timer(config),countdown=new Countdown(),boundaries=new BoundaryCues();
let frame, lock=null, requesting=false, waiting=null, refreshPending=false, reloading=false;
const busy=s=>s.mode==='running'||s.mode==='paused';
const audioFiles=['one','two','three','four','five','go','rest'];
let context,activeSound,audioPrepared,clips,resuming=false,audioFailed=false,requestedAt=0;
const audioSession=navigator.audioSession;
function requestMix(){
 // A foreground cue should coexist with Spotify instead of asking for exclusive playback.
 try{if(audioSession&&audioSession.type!=='ambient')audioSession.type='ambient';}catch{}
}
requestMix();
const rawClips=Promise.all(audioFiles.map(async name=>{const r=await fetch(new URL('../../sounds/'+name+'.mp3',import.meta.url));if(!r.ok)throw Error('Audio file missing');return r.arrayBuffer();}));
rawClips.catch(()=>{audioFailed=true;});
let offlineDecoder;
try{const C=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(C)offlineDecoder=new C(1,1,44100);}catch{}
function decodeWith(decoder){return rawClips.then(list=>Promise.all(list.map(a=>new Promise((resolve,reject)=>{const promise=decoder.decodeAudioData(a.slice(0),resolve,reject);promise?.then(resolve,reject);}))));}
let predecoded=offlineDecoder?decodeWith(offlineDecoder).catch(()=>null):null;
predecoded?.then(r=>{if(r)clips=r;});
function resumeAudio(force=false){
 if(!context||document.hidden||(!force&&resuming)||context.state==='running')return;
 if(!force&&audioSession?.state==='interrupted')return;
 resuming=true;try{context.resume().catch(()=>{}).finally(()=>{resuming=false;});}catch{resuming=false;}
}
function prepare(){
 requestMix();requestedAt=Date.now();
 try{if(!context){
  const C=window.AudioContext||window.webkitAudioContext;if(!C){audioFailed=true;return;}
  context=new C();
  context.addEventListener('statechange',()=>{if(context.state==='running'&&!document.hidden&&timer.mode==='running')tick();});
  // Unlock Web Audio from a real tap, before any async decode or download.
  const b=context.createBufferSource();b.buffer=context.createBuffer(1,1,context.sampleRate);b.connect(context.destination);b.start(0);
 }
 resumeAudio(true);
 if(!audioPrepared)audioPrepared=Promise.resolve(predecoded).then(r=>r||decodeWith(context)).then(r=>{clips=r;return r;}).catch(()=>{audioFailed=true;return null;});
 }catch{audioFailed=true;}
}
const recovery=document.createElement('button');
recovery.id='recover-audio';recovery.hidden=true;recovery.type='button';recovery.textContent='重新啟用倒數語音';
$('offline').after(recovery);
recovery.addEventListener('click',()=>{prepare();tick();});
function canPlay(){return !!clips&&context?.state==='running'&&audioSession?.state!=='interrupted'&&!document.hidden;}
function showAudioRecovery(s){
 recovery.hidden=!(s.mode==='running'&&voice&&volume&&!document.hidden&&!canPlay()&&(audioFailed||Date.now()-requestedAt>600));
}
function stopSound(){if(activeSound){try{activeSound.stop();}catch{}activeSound=null;}}
function play(n){if(!canPlay()||!voice||!volume)return false;
 try{stopSound();const source=context.createBufferSource(),gain=context.createGain();source.buffer=clips[n-1];gain.gain.value=volume/100;source.connect(gain).connect(context.destination);
 source.onended=()=>{if(activeSound===source)activeSound=null;};activeSound=source;source.start();return true;}catch{return false;}}
audioSession?.addEventListener?.('statechange',()=>{
 if(audioSession.state==='interrupted')stopSound();
 else if(timer.mode==='running'&&voice&&volume)resumeAudio();
 if(timer.mode==='running')tick();
});
async function refreshLock(){
 if(!navigator.wakeLock||requesting||lock||document.hidden||timer.mode!=='running')return;
 requesting=true;try{const requested=await navigator.wakeLock.request('screen');if(timer.mode!=='running'||document.hidden){await requested.release();return;}lock=requested;
 requested.addEventListener('release',()=>{if(lock===requested)lock=null;showWake();});}catch{}finally{requesting=false;showWake();}}
function showWake(){const el=$('wake');el.hidden=timer.mode!=='running';el.textContent=lock?'螢幕常亮已啟用':'請保持畫面開啟';}
function releaseLock(){if(lock){const old=lock;lock=null;old.release().catch(()=>{});}showWake();}
const put=(id,v)=>{const el=$(id),t=String(v);if(el.textContent!==t)el.textContent=t;};
let registration=null,versionWorker=null,targetVersion='',checking=false,accepted=false;
function maybeRefresh(s){
 const button=$('update'), pending=waiting||refreshPending;
 button.hidden=!(registration||pending);
 button.disabled=checking||!!(pending&&busy(s));
 put('update',pending?(busy(s)?'訓練結束後更新':targetVersion?'更新至 '+targetVersion:'更新版本'):'檢查更新');
}
function showUpdate(worker){
 if(!worker||worker===versionWorker)return;
 versionWorker=worker;targetVersion='';
 put('updateStatus','有新版本');
 const channel=new MessageChannel();
 const timeout=setTimeout(()=>channel.port1.close(),1500);
 channel.port1.onmessage=event=>{
  clearTimeout(timeout);channel.port1.close();const version=event.data?.version;
  if(versionWorker!==worker||typeof version!=='string'||!/^\d+\.\d+\.\d+$/.test(version))return;
  targetVersion='v'+version;
  put('updateStatus','可更新至 '+targetVersion);
  maybeRefresh(timer.snapshot());
 };
 try{worker.postMessage({type:'HIIT_GET_VERSION'},[channel.port2]);}catch{clearTimeout(timeout);channel.port1.close();}
}
function render(){
 const s=timer.snapshot(),p=s.phase,q=s.next;
 $('hero').dataset.phase=p?.type??'done';$('nextCard').dataset.phase=q?.type??'done';
 put('phase',p?label[p.type]:'訓練完成');put('digits',clock(s.seconds));put('mode',{idle:'待開始',running:'進行中',paused:'已暫停',done:'已完成'}[s.mode]);
 put('sequence',p?.set?'循環 '+p.set+' / '+config.sets+' ・ 週期 '+p.rep+' / '+config.reps:'');
 put('next',q?label[q.type]:p?'訓練完成':'—');put('nextTime',q?clock(q.seconds):'—');
 put('reps',s.remainingReps);put('sets',s.remainingSets);put('total',clock(s.totalSeconds));
 $('fill').style.transform='scaleX('+(p?Math.min(1,(p.end-s.elapsed)/(p.end-p.start)):0)+')';
 put('primary',{idle:'▶ 開始',running:'Ⅱ 暫停',paused:'▶ 繼續',done:'↻ 再做一次'}[s.mode]);
 $('skip').disabled=!busy(s);$('reset').disabled=s.mode==='idle';maybeRefresh(s);if(dialog.open)syncSettingsLock(s);
 // Wait for the current cue to be playable; never queue expired seconds.
 const audible=voice&&volume&&!document.hidden;
 const boundary=boundaries.observe(s,Date.now(),!!audible);
 if(boundary&&canPlay()&&play(boundary))boundaries.consume();
 const n=audible&&(!canPlay()||activeSound||boundary)?null:countdown.cue(s,!!audible);
 if(n)play(n);showAudioRecovery(s);
 if(s.mode==='done')releaseLock();
 return s;
}
function loop(){frame=undefined;if(render().mode==='running'&&!document.hidden)frame=requestAnimationFrame(loop);}
function tick(){if(frame!==undefined)cancelAnimationFrame(frame);loop();}
$('primary').addEventListener('click',()=>{if(timer.mode==='running'){timer.pause();stopSound();releaseLock();}
 else{if(timer.mode==='done')countdown.clear();if(voice)prepare();timer.start();refreshLock();}tick();});
$('reset').addEventListener('click',()=>{timer.reset(config);countdown.clear();stopSound();releaseLock();tick();});
$('skip').addEventListener('click',()=>{stopSound();timer.skip();boundaries.sync(timer.snapshot(),Date.now());tick();});
function foreground(){if(document.hidden){stopSound();releaseLock();boundaries.clear();}else if(timer.mode==='running'){if(voice&&volume){requestMix();resumeAudio();}refreshLock();}tick();}
document.addEventListener('visibilitychange',foreground);window.addEventListener('pageshow',foreground);
window.addEventListener('pagehide',()=>{stopSound();releaseLock();boundaries.clear();});

function persist(){if(!save(prefKey,{config,voice,volume}))put('templateNotice','儲存空間不可用，本次變更不會保留。');}
const form=$('settingsForm'),dialog=$('settings'),fields={};
const unlockEdit=document.createElement('button');
unlockEdit.id='unlock-edit';unlockEdit.type='button';unlockEdit.hidden=true;
unlockEdit.textContent='結束這輪並修改設定';
$('notice').after(unlockEdit);
function syncSettingsLock(s){
 const locked=busy(s);
 if($('timing').disabled!==locked)$('timing').disabled=locked;
 if($('templateGroup').disabled!==locked)$('templateGroup').disabled=locked;
 $('notice').hidden=!locked;unlockEdit.hidden=!locked;
 if(locked)put('notice','這輪尚未結束（含暫停）。可以先調語音，或結束這輪來修改時間及模板。');
}
unlockEdit.addEventListener('click',()=>{
 if(!busy(timer.snapshot())){syncSettingsLock(timer.snapshot());return;}
 if(!window.confirm('要結束並重置這輪訓練嗎？目前的進度不會保留。'))return;
 timer.reset(config);countdown.clear();stopSound();releaseLock();fill();
 tick();fields.ready.focus({preventScroll:true});
});
for(const [k,[min,max]] of Object.entries(bounds)){
 const row=document.createElement('label');row.className='setting-row';row.htmlFor='setting-'+k;
 const name=document.createElement('span');name.textContent=longLabel[k];const unit=document.createElement('small');unit.textContent=k==='reps'||k==='sets'?'次':'秒';name.append(unit);
 const input=document.createElement('input');Object.assign(input,{id:'setting-'+k,type:'number',inputMode:'numeric',min,max,step:1,required:true});fields[k]=input;row.append(name,input);$('fields').append(row);
 input.addEventListener('change',()=>applyFields());
}
function fill(){for(const [k,el] of Object.entries(fields))el.value=config[k];}
function applyFields(){if(busy(timer.snapshot()))return;
 const values=Object.fromEntries(Object.entries(fields).map(([k,el])=>[k,el.value===''?config[k]:el.value]));const next=normalize(values);
 if(Object.keys(next).some(k=>next[k]!==config[k])){config=next;timer.reset(config);countdown.clear();persist();tick();}fill();}
function templateMenu(selected=-1){const el=$('templates');el.replaceChildren(new Option(templates.length?'選擇模板':'尚無模板',''));
 for(const [i,t] of templates.entries())el.add(new Option(t.name,String(i),false,i===selected));}
function applyAudio(){voice=$('voice').checked;volume=Number($('volume').value);put('volumeOut',volume+'%');
 if(volume===0||!voice)stopSound();else prepare();persist();}
$('voice').addEventListener('change',applyAudio);$('volume').addEventListener('input',applyAudio);
$('sample').addEventListener('click',async()=>{if(timer.mode==='running'){put('audioNotice','請先暫停訓練再試聽。');return;}
 prepare();await audioPrepared;if(!voice||volume===0){put('audioNotice','請開啟語音並調高音量。');return;}put('audioNotice',play(5)?'正在播放 Five':'目前無法播放；請確認媒體音量與靜音模式，再點一次試聽。');});
$('open').addEventListener('click',()=>{const s=timer.snapshot();fill();templateMenu();$('voice').checked=voice;$('volume').value=volume;put('volumeOut',volume+'%');
 syncSettingsLock(s);put('audioNotice','');put('templateNotice','');dialog.showModal();});
$('close').addEventListener('click',()=>{applyFields();dialog.close();});
form.addEventListener('submit',e=>{e.preventDefault();applyFields();dialog.close();});
const selected=()=>{const v=$('templates').value;return v===''?-1:Number(v);};
$('loadTemplate').addEventListener('click',()=>{if(busy(timer.snapshot()))return;const t=templates[selected()];if(!t){put('templateNotice','請先選擇模板。');return;}config=normalize(t.config);timer.reset(config);countdown.clear();fill();persist();tick();put('templateNotice','已載入「'+t.name+'」。');});
$('saveTemplate').addEventListener('click',()=>{if(busy(timer.snapshot()))return;applyFields();const name=$('templateName').value.trim();if(!name){put('templateNotice','請輸入模板名稱。');return;}
 let i=templates.findIndex(t=>t.name===name),next=templates.slice();if(i<0&&next.length>=30){put('templateNotice','最多可儲存 30 組模板。');return;}
 if(i<0)i=next.length;else if(!window.confirm('更新「'+name+'」？'))return;
 next[i]={name,config};if(!save(templateKey,next)){put('templateNotice','儲存空間不可用。');return;}
 templates=next;templateMenu(i);$('templateName').value='';put('templateNotice','已儲存「'+name+'」。');});
$('deleteTemplate').addEventListener('click',()=>{if(busy(timer.snapshot()))return;const i=selected(),t=templates[i];if(!t){put('templateNotice','請先選擇模板。');return;}
 if(!window.confirm('刪除「'+t.name+'」？'))return;const next=templates.filter((_,j)=>j!==i);if(!save(templateKey,next)){put('templateNotice','無法儲存變更。');return;}
 templates=next;templateMenu();put('templateNotice','已刪除模板。');});
function refresh(){if(!reloading){reloading=true;location.reload();}}
if('serviceWorker' in navigator){
 let hadController=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(hadController){refreshPending=true;waiting=null;const s=timer.snapshot();
   if(accepted&&!busy(s)){refresh();return;}
   showUpdate(navigator.serviceWorker.controller);maybeRefresh(s);
  }
  hadController=true;
 });
 let announce=()=>{};
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
  registration=reg;
  announce=()=>{if(reg.waiting&&navigator.serviceWorker.controller){waiting=reg.waiting;showUpdate(waiting);maybeRefresh(timer.snapshot());}};
  const watch=w=>w?.addEventListener('statechange',()=>{
   announce();
   if(w.state==='redundant'&&!reg.waiting)put('updateStatus','新版未能下載，仍使用 '+appVersion);
  });
  watch(reg.installing);announce();maybeRefresh(timer.snapshot());
  reg.addEventListener('updatefound',()=>watch(reg.installing));
  let lastCheck=Date.now();window.addEventListener('pageshow',()=>{if(navigator.onLine&&Date.now()-lastCheck>60000){lastCheck=Date.now();reg.update().catch(()=>{});}});
  return navigator.serviceWorker.ready;
 }).then(()=>put('offline','離線資源已備妥')).catch(()=>put('offline','無法準備離線資源'));
 $('update').addEventListener('click',async()=>{
  const s=timer.snapshot();
  if(waiting||refreshPending){
   if(busy(s))return;
   if(refreshPending){refresh();return;}
   accepted=true;waiting.postMessage({type:'HIIT_SKIP_WAITING'});return;
  }
  if(!registration||checking)return;
  if(!navigator.onLine){put('updateStatus','目前離線，正在使用 '+appVersion);return;}
  checking=true;put('updateStatus','正在檢查…');maybeRefresh(s);
  try{await registration.update();announce();
   if(!waiting&&!refreshPending)put('updateStatus',registration.installing?'正在下載新版…':'目前已是最新版本 '+appVersion);
  }catch{put('updateStatus','無法檢查更新，仍使用 '+appVersion);}
  finally{checking=false;maybeRefresh(timer.snapshot());}
 });
}else put('offline','目前環境不支援離線安裝');
tick();
