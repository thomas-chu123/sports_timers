export const defaults={ready:5,work:30,rest:15,reps:4,sets:3,between:30,cool:30};
export const bounds={ready:[0,3600],work:[1,3600],rest:[0,3600],reps:[1,30],sets:[1,20],between:[0,3600],cool:[0,3600]};
export function normalize(data={}){return Object.fromEntries(Object.entries(bounds).map(([key,[lo,hi]])=>{const raw=data?.[key],n=raw===''||raw==null?NaN:Number(raw);return [key,Number.isFinite(n)?Math.min(hi,Math.max(lo,Math.round(n))):defaults[key]]}));}
export function plan(input){const c=normalize(input),out=[];let end=0;
 const add=(type,seconds,set=0,rep=0)=>{if(seconds){const start=end;end+=seconds*1000;out.push({type,start,end,seconds,set,rep});}};
 add('ready',c.ready);
 for(let s=1;s<=c.sets;s++){for(let r=1;r<=c.reps;r++){add('work',c.work,s,r);if(r<c.reps)add('rest',c.rest,s,r);}
 if(s<c.sets)add('between',c.between,s,c.reps);}
 add('cool',c.cool);return out;}
export class Timer{
 constructor(input,now=()=>Date.now(),onElapsed=null){this.now=now;this.onElapsed=onElapsed;this.reset(input);}
 reset(input=this.config){this.config=normalize(input);this.phases=plan(this.config);this.total=this.phases.at(-1).end;this.elapsed=0;this.accounted=0;this.anchor=0;this.mode='idle';}
 start(){if(this.mode==='done')this.reset();if(this.mode==='idle'||this.mode==='paused'){this.anchor=this.now();this.mode='running';}}
 snapshot(){const now=this.now(),running=this.mode==='running';
 const elapsed=Math.max(0,Math.min(this.total,this.elapsed+(running?Math.max(0,now-this.anchor):0)));
 if(running&&elapsed>this.accounted){
  const from=this.accounted;this.accounted=elapsed;
  this.onElapsed?.(this.phases,from,elapsed,this.anchor-this.elapsed,now);
 }
 if(elapsed>=this.total){this.mode='done';this.elapsed=this.total;}
 const index=this.phases.findIndex(p=>elapsed<p.end),phase=this.phases[index],next=this.phases[index+1];
 const c=this.config, rep=phase?.rep??0,set=phase?.set??0;
 const remainingReps=!phase||phase.type==='cool'?0:phase.type==='ready'?c.reps:phase.type==='work'?c.reps-rep+1:phase.type==='between'?c.reps:c.reps-rep;
 const remainingSets=!phase||phase.type==='cool'?0:phase.type==='between'?c.sets-set:c.sets-(set||1)+1;
 return {mode:this.mode,elapsed,index,phase,next:phase?next:undefined,seconds:phase?Math.ceil((phase.end-elapsed)/1000):0,totalSeconds:Math.ceil((this.total-elapsed)/1000),remainingReps,remainingSets};}
 pause(){if(this.mode==='running'){const s=this.snapshot();if(s.mode!=='done'){this.elapsed=s.elapsed;this.mode='paused';}}}
 skip(){const s=this.snapshot();if(!s.phase)return;this.elapsed=s.phase.end;this.accounted=this.elapsed;this.anchor=this.now();this.snapshot();}
}
export class Countdown{
 seen=new Set();
 clear(){this.seen.clear();}
 cue(s,visible=true){if(s.mode!=='running'||s.seconds<1||s.seconds>5)return null;
 const key=s.index+':'+s.seconds;if(this.seen.has(key))return null;this.seen.add(key);return visible?s.seconds:null;}
}
export function clock(seconds){const m=Math.floor(seconds/60),s=seconds%60;return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');}


/** Emits transition clips only for a naturally observed boundary. 6=GO, 7=REST, 8=Completed. */
export class BoundaryCues{
 clear(){this.prev=null;this.pending=null;}
 sync(s,now){this.prev={s,now};this.pending=null;}
 consume(){this.pending=null;}
 observe(s,now,enabled){
  const prior=this.prev;
  this.prev={s,now};
  if(!enabled||s.mode==='idle'||s.mode==='paused'){this.pending=null;return null;}
  if(prior){
   const p=prior.s;
   const start=p.mode==='idle'&&s.mode==='running'&&s.elapsed<360;
   const natural=p.mode==='running'&&now-prior.now<=360&&(
    (s.index===p.index+1&&s.phase&&s.elapsed-s.phase.start<=360)||
    (s.mode==='done'&&p.next===undefined&&p.phase&&p.phase.end-p.elapsed<=360)
   );
   if(start||natural){
    const value=s.phase?.type==='work'?6:p.phase?.type==='work'?7:
     s.mode==='done'&&p.phase?.type==='cool'?8:null;
    this.pending=value?{value,until:now+450,index:s.index}:null;
   }else if(p.index!==s.index)this.pending=null;
  }
  if(this.pending&&now<=this.pending.until&&this.pending.index===s.index)return this.pending.value;
  this.pending=null;return null;
 }
}
