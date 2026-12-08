import './version.js';
import {MonthlyStats} from './stats.mjs';
import {safeLanguage,translate} from './i18n.mjs';
import{Timer,Countdown,BoundaryCues,bounds,clock,normalize}from './timer.mjs';
const $=id=>document.getElementById(id);
const appVersion='v'+globalThis.HIIT_VERSION;

const prefKey='hiit-timer:preferences:v1',templateKey='hiit-timer:templates:v1';
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f;}catch{return f;}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true;}catch{return false;}};
const t=(key,args)=>translate(language,key,args);
const localizedMessages=new Map();
function setLocalized(el,key){el.dataset.i18n=key;el.textContent=t(key);}
function message(id,key,args={}){localizedMessages.set(id,[key,args]);put(id,key?t(key,args):'');}
function applyLanguage(){
 document.documentElement.lang=language;
 document.title='HIIT Timer｜'+t('subtitle');
 $('language').value=language;
 for(const el of document.querySelectorAll('[data-i18n]'))el.textContent=t(el.dataset.i18n);
 for(const el of document.querySelectorAll('[data-i18n-aria]'))el.setAttribute('aria-label',t(el.dataset.i18nAria));
 for(const el of document.querySelectorAll('[data-i18n-placeholder]'))el.placeholder=t(el.dataset.i18nPlaceholder);
 for(const [id,[key,args]] of localizedMessages)put(id,key?t(key,args):'');
 put('appVersion',t('currentVersion',{version:appVersion}));
 showWake();
 templateMenu(selected());
}
const old=read(prefKey,{});let language=safeLanguage(old?.language),config=normalize(old?.config),voice=old?.voice!==false,volume=Number.isFinite(old?.volume)?Math.max(0,Math.min(100,old.volume)):85;
const safeVoice=value=>value==='male'?'male':'female';
let voiceStyle=safeVoice(old?.voiceStyle);
$('voiceStyle').value=voiceStyle;
const configKeys=Object.keys(bounds);
const sameWorkout=(a,b)=>configKeys.every(key=>a[key]===b[key]);
let templates=read(templateKey,[]);
templates=Array.isArray(templates)?templates.filter(x=>typeof x?.name==='string'&&x.config).slice(0,30).map(x=>({name:x.name,config:normalize(x.config)})):[];
const oldMatch=typeof old?.loadedTemplate==='string'&&templates.some(x=>x.name===old.loadedTemplate)?old.loadedTemplate:null;
// Before v1.8.0 the app did not persist the loaded name. Restore it only from an exact, unique match.
const legacyMatches=old?.config&&!Object.hasOwn(old,'loadedTemplate')?templates.filter(x=>sameWorkout(x.config,config)):[];
let loadedTemplate=oldMatch??(legacyMatches.length===1?legacyMatches[0].name:null);
const statsKey='hiit-timer:monthly-work:v1';
const trainingLog=new MonthlyStats(()=>read(statsKey,null),data=>save(statsKey,data));
const timer=new Timer(config,undefined,(...elapsed)=>trainingLog.record(...elapsed)),countdown=new Countdown(),boundaries=new BoundaryCues();
let frame, lock=null, requesting=false, waiting=null, refreshPending=false, reloading=false;
const busy=s=>s.mode==='running'||s.mode==='paused';
const audioFiles=['one','two','three','four','five','go','rest','completed'];
let context,activeSound,resuming=false,requestedAt=0,previewRequest=0;
const audioSession=navigator.audioSession;
function requestMix(){
 // A foreground cue should coexist with Spotify instead of asking for exclusive playback.
 try{if(audioSession&&audioSession.type!=='ambient')audioSession.type='ambient';}catch{}
}
requestMix();
let offlineDecoder;
try{const C=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(C)offlineDecoder=new C(1,1,44100);}catch{}
const voiceBanks=Object.fromEntries(['female','male'].map(style=>{
 const folder=style==='female'?'female/':'';
 const raw=Promise.all(audioFiles.map(async name=>{const r=await fetch(new URL('../../sounds/'+folder+name+'.mp3',import.meta.url));if(!r.ok)throw Error('Audio file missing');return r.arrayBuffer();}));
 const bank={raw,clips:null,prepared:null,failed:false};
 raw.catch(()=>{bank.failed=true;});
 bank.predecoded=offlineDecoder?decodeWith(offlineDecoder,raw).then(clips=>bank.clips=clips).catch(()=>null):null;
 return [style,bank];
}));
function decodeWith(decoder,raw){return raw.then(list=>Promise.all(list.map(a=>new Promise((resolve,reject)=>{const promise=decoder.decodeAudioData(a.slice(0),resolve,reject);promise?.then(resolve,reject);}))));}
function resumeAudio(force=false){
 if(!context||document.hidden||(!force&&resuming)||context.state==='running')return;
 if(!force&&audioSession?.state==='interrupted')return;
 resuming=true;try{context.resume().catch(()=>{}).finally(()=>{resuming=false;});}catch{resuming=false;}
}
function prepare(){
 const bank=voiceBanks[voiceStyle];
 requestMix();requestedAt=Date.now();
 try{if(!context){
  const C=window.AudioContext||window.webkitAudioContext;if(!C){bank.failed=true;return;}
  context=new C();
  context.addEventListener('statechange',()=>{if(context.state==='running'&&!document.hidden&&timer.mode==='running')tick();});
  // Unlock Web Audio from a real tap, before any async decode or download.
  const b=context.createBufferSource();b.buffer=context.createBuffer(1,1,context.sampleRate);b.connect(context.destination);b.start(0);
 }
 resumeAudio(true);
 if(!bank.prepared)bank.prepared=Promise.resolve(bank.predecoded).then(r=>r||decodeWith(context,bank.raw)).then(r=>bank.clips=r).catch(()=>{bank.failed=true;return null;});
 return bank.prepared;
 }catch{bank.failed=true;}
}
const recovery=document.createElement('button');
recovery.id='recover-audio';recovery.hidden=true;recovery.type='button';setLocalized(recovery,'recover');
$('offline').after(recovery);
recovery.addEventListener('click',()=>{prepare();tick();});
function canPlay(){return !!voiceBanks[voiceStyle].clips&&context?.state==='running'&&audioSession?.state!=='interrupted'&&!document.hidden;}
function showAudioRecovery(s){
 recovery.hidden=!(s.mode==='running'&&voice&&volume&&!document.hidden&&!canPlay()&&(voiceBanks[voiceStyle].failed||Date.now()-requestedAt>600));
}
function stopSound(){if(activeSound){try{activeSound.stop();}catch{}activeSound=null;}}
function play(n){if(!canPlay()||!voice||!volume)return false;
 try{stopSound();const source=context.createBufferSource(),gain=context.createGain();source.buffer=voiceBanks[voiceStyle].clips[n-1];gain.gain.value=volume/100;source.connect(gain).connect(context.destination);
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
function showWake(){const el=$('wake');el.hidden=timer.mode!=='running';el.textContent=t(lock?'wakeActive':'wakeInactive');}
function releaseLock(){if(lock){const old=lock;lock=null;old.release().catch(()=>{});}showWake();}
const put=(id,v)=>{const el=$(id),t=String(v);if(el.textContent!==t)el.textContent=t;};
let registration=null,versionWorker=null,targetVersion='',checking=false,accepted=false;
function maybeRefresh(s){
 const button=$('update'), pending=waiting||refreshPending;
 button.hidden=!(registration||pending);
 button.disabled=checking||!!(pending&&busy(s));
 put('update',t(pending?(busy(s)?'updateWhenDone':targetVersion?'updateTo':'updateNow'):'updateCheck',{version:targetVersion}));
}
function showUpdate(worker){
 if(!worker||worker===versionWorker)return;
 versionWorker=worker;targetVersion='';
 message('updateStatus','updateNew');
 const channel=new MessageChannel();
 const timeout=setTimeout(()=>channel.port1.close(),1500);
 channel.port1.onmessage=event=>{
  clearTimeout(timeout);channel.port1.close();const version=event.data?.version;
  if(versionWorker!==worker||typeof version!=='string'||!/^\d+\.\d+\.\d+$/.test(version))return;
  targetVersion='v'+version;
  message('updateStatus','updateAvailable',{version:targetVersion});
  maybeRefresh(timer.snapshot());
 };
 try{worker.postMessage({type:'HIIT_GET_VERSION'},[channel.port2]);}catch{clearTimeout(timeout);channel.port1.close();}
}
const statsDialog=$('monthStats');
let drawnAt=-1;
function statTime(ms,compact=false){
 if(ms==null)return '–';
 const seconds=ms>0?Math.max(1,Math.floor(ms/1000)):0;
 const m=Math.floor(seconds/60),h=Math.floor(m/60),s=seconds%60;
 if(!m)return t('statSec',{n:seconds});
 if(compact)return h?t('statHour',{n:Number((seconds/3600).toFixed(1))}):t('statMin',{n:m});
 return h?t('statHourMin',{h,m:m%60}):t(s?'statMinSec':'statMin',{m,s,n:m});
}
function drawStats(now=Date.now(),force=false){
 if(!force&&now>=drawnAt&&now-drawnAt<1000)return;
 drawnAt=now;
 const {month,weeks,total,average,saved}=trainingLog.summary(now);
 put('statsMonth',new Intl.DateTimeFormat(language,{year:'numeric',month:'long'}).format(month));
 const weekday=new Intl.DateTimeFormat(language,{weekday:'short',timeZone:'UTC'});
 const hd=(...labels)=>{const node=document.createElement('th');node.scope='col';
  for(const label of labels){const line=document.createElement('span');line.textContent=label;node.append(line);}
  return node;};
 $('statsWeekdays').replaceChildren(...Array.from({length:7},(_,i)=>hd(weekday.format(new Date(Date.UTC(2024,0,1+i))))),hd(t('weekTotal'),t('weekAverage')));
 const rows=weeks.map(w=>{
  const row=document.createElement('tr');
  for(const day of w.days){
   const cell=row.insertCell();
   if(!day)continue;
   const {day:n,ms,today}=day;
   cell.dataset.day=n;
   cell.className=ms===null?'future':ms>0?'active':'';
   if(today)cell.setAttribute('aria-current','date');
   const date=document.createElement('span'),spent=document.createElement('span');
   date.className='date';date.textContent=n;
   spent.className='spent';spent.textContent=statTime(ms,true);
   if(ms!==null)cell.title=statTime(ms);
   cell.append(date,spent);
  }
  const avg=row.insertCell();avg.className='week-avg';
  const weekTotal=document.createElement('span'),daily=document.createElement('span');
  weekTotal.className='week-total';weekTotal.textContent=statTime(w.total,true);
  daily.className='week-daily';daily.textContent=statTime(w.average,true);
  if(w.average!=null)avg.title=t('weekTotal')+' '+statTime(w.total)+' / '+t('weekAverage')+' '+statTime(w.average);
  avg.append(weekTotal,daily);
  return row;
 });
 $('statsCalendar').replaceChildren(...rows);
 put('statsTotal',statTime(total));put('statsAverage',statTime(average));
 $('statsSaveError').hidden=saved;
}
$('openStats').addEventListener('click',()=>{
 timer.snapshot();trainingLog.flush(Date.now(),true);drawStats(Date.now(),true);statsDialog.showModal();
});
$('closeStats').addEventListener('click',()=>statsDialog.close());
function checkpoint(){
 timer.snapshot();
 trainingLog.flush(Date.now(),true);
}

function showWorkoutTemplate(){
 const item=loadedTemplate===null?null:templates.find(x=>x.name===loadedTemplate);
 const el=$('activeTemplate');
 el.hidden=!item;
 put('activeTemplate',item?(sameWorkout(item.config,config)?item.name:t('templateUnsaved',{name:item.name})):'');
}
function render(){
 const s=timer.snapshot(),p=s.phase,q=s.next,now=Date.now();
 trainingLog.flush(now,s.mode==='done');if(statsDialog.open)drawStats(now);
 $('hero').dataset.phase=p?.type??'done';$('nextCard').dataset.phase=q?.type??'done';
 showWorkoutTemplate();put('phase',p?t(p.type):t('complete'));put('digits',clock(s.seconds));put('mode',t('state.'+s.mode));
 put('sequence',p?.set?t('sequence',{s:p.set,sets:config.sets,r:p.rep,reps:config.reps}):'');
 put('next',q?t(q.type):p?t('complete'):'—');put('nextTime',q?clock(q.seconds):'—');
 put('reps',s.remainingReps);put('sets',s.remainingSets);put('total',clock(s.totalSeconds));
 $('fill').style.transform='scaleX('+(p?Math.min(1,(p.end-s.elapsed)/(p.end-p.start)):0)+')';
 put('primary',t('start.'+s.mode));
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
function loop(){frame=undefined;const s=render();if((s.mode==='running'||boundaries.pending)&&!document.hidden)frame=requestAnimationFrame(loop);}
function tick(){if(frame!==undefined)cancelAnimationFrame(frame);loop();}
$('primary').addEventListener('click',()=>{if(timer.mode==='running'){timer.pause();trainingLog.flush(Date.now(),true);stopSound();releaseLock();}
 else{if(timer.mode==='done')countdown.clear();if(voice)prepare();timer.start();refreshLock();}tick();});
$('reset').addEventListener('click',()=>{checkpoint();timer.reset(config);countdown.clear();stopSound();releaseLock();tick();});
$('skip').addEventListener('click',()=>{stopSound();timer.skip();boundaries.sync(timer.snapshot(),Date.now());tick();});
function foreground(){trainingLog.roll(Date.now());if(document.hidden){checkpoint();stopSound();releaseLock();boundaries.clear();}else if(timer.mode==='running'){if(voice&&volume){requestMix();resumeAudio();}refreshLock();}tick();}
document.addEventListener('visibilitychange',foreground);window.addEventListener('pageshow',foreground);
window.addEventListener('pagehide',()=>{checkpoint();stopSound();releaseLock();boundaries.clear();});

function persist(){if(!save(prefKey,{config,voice,volume,language,voiceStyle,loadedTemplate}))message('templateNotice','storageUnavailable');}
const form=$('settingsForm'),dialog=$('settings'),fields={};
const unlockEdit=document.createElement('button');
unlockEdit.id='unlock-edit';unlockEdit.type='button';unlockEdit.hidden=true;
setLocalized(unlockEdit,'unlock');
$('notice').after(unlockEdit);
function syncSettingsLock(s){
 const locked=busy(s);
 if($('timing').disabled!==locked)$('timing').disabled=locked;
 if($('templateGroup').disabled!==locked)$('templateGroup').disabled=locked;
 $('notice').hidden=!locked;unlockEdit.hidden=!locked;
 if(locked)message('notice','locked');
}
unlockEdit.addEventListener('click',()=>{
 if(!busy(timer.snapshot())){syncSettingsLock(timer.snapshot());return;}
 if(!window.confirm(t('unlockConfirm')))return;
 checkpoint();timer.reset(config);countdown.clear();stopSound();releaseLock();fill();
 tick();fields.ready.focus({preventScroll:true});
});
for(const [k,[min,max]] of Object.entries(bounds)){
 const row=document.createElement('label');row.className='setting-row';row.htmlFor='setting-'+k;
 const name=document.createElement('span');const title=document.createElement('span');setLocalized(title,'field.'+k);const unit=document.createElement('small');setLocalized(unit,k==='reps'||k==='sets'?'unitRep':'unitSec');name.append(title,unit);
 const input=document.createElement('input');Object.assign(input,{id:'setting-'+k,type:'number',inputMode:'numeric',min,max,step:1,required:true});fields[k]=input;row.append(name,input);$('fields').append(row);
 input.addEventListener('change',()=>applyFields());
}
function fill(){for(const [k,el] of Object.entries(fields))el.value=config[k];}
function applyFields(){if(busy(timer.snapshot()))return;
 const values=Object.fromEntries(Object.entries(fields).map(([k,el])=>[k,el.value===''?config[k]:el.value]));const next=normalize(values);
 if(Object.keys(next).some(k=>next[k]!==config[k])){config=next;timer.reset(config);countdown.clear();persist();tick();}fill();}
function syncTemplateSave(){
 const entry=templates[selected()];
 $('updateTemplate').disabled=loadedTemplate===null||entry?.name!==loadedTemplate;
}
function templateMenu(index=templates.findIndex(x=>x.name===loadedTemplate)){
 const el=$('templates');el.replaceChildren(new Option(t(templates.length?'chooseTemplate':'noTemplates'),''));
 for(const [i,entry] of templates.entries())el.add(new Option(entry.name,String(i),false,i===index));
 syncTemplateSave();
}
function applyAudio(){voice=$('voice').checked;volume=Number($('volume').value);put('volumeOut',volume+'%');
 if(volume===0||!voice)stopSound();else prepare();persist();}
$('voice').addEventListener('change',applyAudio);$('volume').addEventListener('input',applyAudio);
$('voiceStyle').addEventListener('change',()=>{
 const next=safeVoice($('voiceStyle').value);if(next===voiceStyle)return;
 voiceStyle=next;previewRequest++;stopSound();
 message('audioNotice','');if(voice&&volume)prepare();persist();
});
$('sample').addEventListener('click',async()=>{if(timer.mode==='running'){message('audioNotice','previewPause');return;}
 if(!voice||volume===0){message('audioNotice','previewEnable');return;}
 const request=++previewRequest;await prepare();
 if(request!==previewRequest||!dialog.open||timer.mode==='running')return;
 if(!voice||volume===0){message('audioNotice','previewEnable');return;}
 message('audioNotice',play(5)?'previewPlaying':'previewFailed');});
$('open').addEventListener('click',()=>{const s=timer.snapshot();fill();templateMenu();$('voice').checked=voice;$('volume').value=volume;put('volumeOut',volume+'%');
 syncSettingsLock(s);message('audioNotice','');message('templateNotice','');dialog.showModal();});
$('close').addEventListener('click',()=>{applyFields();dialog.close();});
dialog.addEventListener('close',()=>{previewRequest++;});
form.addEventListener('submit',e=>{e.preventDefault();applyFields();dialog.close();});
const selected=()=>{const v=$('templates').value;return v===''?-1:Number(v);};
$('templates').addEventListener('change',()=>{syncTemplateSave();message('templateNotice','');});
$('loadTemplate').addEventListener('click',()=>{
 if(busy(timer.snapshot()))return;
 const entry=templates[selected()];if(!entry){message('templateNotice','templatePick');return;}
 config=normalize(entry.config);loadedTemplate=entry.name;syncTemplateSave();
 timer.reset(config);countdown.clear();fill();persist();tick();message('templateNotice','templateLoaded',{name:entry.name});
});
function storeTemplate(i,name,notice){
 const next=templates.slice();
 next[i]={name,config};
 if(!save(templateKey,next)){message('templateNotice','templateStorage');return false;}
 templates=next;loadedTemplate=name;templateMenu(i);message('templateNotice',notice,{name});persist();showWorkoutTemplate();return true;
}
$('updateTemplate').addEventListener('click',()=>{
 if(busy(timer.snapshot()))return;
 const i=selected(),entry=templates[i];
 if(loadedTemplate===null||entry?.name!==loadedTemplate)return;
 applyFields();storeTemplate(i,entry.name,'templateUpdated');
});
$('saveTemplate').addEventListener('click',()=>{
 if(busy(timer.snapshot()))return;
 applyFields();const name=$('templateName').value.trim();
 if(!name){message('templateNotice','templateName');return;}
 let i=templates.findIndex(entry=>entry.name===name);
 if(i<0&&templates.length>=30){message('templateNotice','templateLimit');return;}
 if(i<0)i=templates.length;else if(!window.confirm(t('templateOverwrite',{name})))return;
 if(storeTemplate(i,name,'templateSaved'))$('templateName').value='';
});
$('deleteTemplate').addEventListener('click',()=>{
 if(busy(timer.snapshot()))return;
 const i=selected(),entry=templates[i];if(!entry){message('templateNotice','templatePick');return;}
 if(!window.confirm(t('templateDelete',{name:entry.name})))return;
 const next=templates.filter((_,j)=>j!==i);
 if(!save(templateKey,next)){message('templateNotice','templateDeleteFail');return;}
 if(loadedTemplate===entry.name)loadedTemplate=null;
 templates=next;templateMenu();message('templateNotice','templateDeleted');persist();showWorkoutTemplate();
});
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
   if(w.state==='redundant'&&!reg.waiting)message('updateStatus','updateFailedDownload',{version:appVersion});
  });
  watch(reg.installing);announce();maybeRefresh(timer.snapshot());
  reg.addEventListener('updatefound',()=>watch(reg.installing));
  let lastCheck=Date.now();window.addEventListener('pageshow',()=>{if(navigator.onLine&&Date.now()-lastCheck>60000){lastCheck=Date.now();reg.update().catch(()=>{});}});
  return navigator.serviceWorker.ready;
 }).then(()=>message('offline','offlineReady')).catch(()=>message('offline','offlineFailed'));
 $('update').addEventListener('click',async()=>{
  const s=timer.snapshot();
  if(waiting||refreshPending){
   if(busy(s))return;
   if(refreshPending){refresh();return;}
   accepted=true;waiting.postMessage({type:'HIIT_SKIP_WAITING'});return;
  }
  if(!registration||checking)return;
  if(!navigator.onLine){message('updateStatus','updateOffline',{version:appVersion});return;}
  checking=true;message('updateStatus','updateChecking');maybeRefresh(s);
  try{await registration.update();announce();
   if(!waiting&&!refreshPending)message('updateStatus',registration.installing?'updateDownloading':'updateLatest',{version:appVersion});
  }catch{message('updateStatus','updateFailed',{version:appVersion});}
  finally{checking=false;maybeRefresh(timer.snapshot());}
 });
}else message('offline','offlineUnsupported');
$('language').addEventListener('change',()=>{language=safeLanguage($('language').value);applyLanguage();persist();render();});
applyLanguage();
tick();
