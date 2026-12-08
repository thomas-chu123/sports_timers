import test from 'node:test';import assert from 'node:assert/strict';import{Timer,Countdown,BoundaryCues,plan,defaults,normalize,clock}from '../src/js/timer.mjs';
const fixture={ready:5,work:7,rest:3,reps:2,sets:2,between:6,cool:4};
function edit(){let t=0;return {timer:new Timer(fixture,()=>t),at:n=>{t=n;}};}
test('default 09:50 and phase order replaces the last rest in each set',()=>{const p=plan(defaults);assert.equal(p.at(-1).end,590000);assert.equal(p.filter(x=>x.type==='work').length,12);assert.equal(p.filter(x=>x.type==='rest').length,9);assert.equal(p.filter(x=>x.type==='between').length,2);});
test('duration clamps and zero-length phases are skipped',()=>{assert.equal(normalize({work:0}).work,1);assert.equal(normalize({sets:0}).sets,1);assert.deepEqual(plan({ready:0,work:1,rest:0,reps:1,sets:1,cool:0}).map(x=>x.type),['work']);});
test('pause and resume preserve partial seconds',()=>{const {timer:t,at}=edit();t.start();at(1200);t.pause();assert.equal(t.snapshot().seconds,4);at(9000);assert.equal(t.snapshot().elapsed,1200);t.start();at(12800);assert.equal(t.snapshot().phase.type,'work');assert.equal(t.snapshot().seconds,7);});
test('skip, reset, next and completion',()=>{const {timer:t,at}=edit();t.start();t.skip();assert.equal(t.snapshot().phase.type,'work');assert.equal(t.snapshot().next.type,'rest');t.pause();t.skip();assert.equal(t.snapshot().mode,'paused');assert.equal(t.snapshot().phase.type,'rest');t.reset();assert.equal(t.snapshot().mode,'idle');assert.equal(t.snapshot().seconds,5);t.start();at(100000);assert.equal(t.snapshot().mode,'done');assert.equal(t.snapshot().next,undefined);t.start();assert.equal(t.snapshot().seconds,5);});
test('one foreground tick can catch up across multiple phases',()=>{const {timer:t,at}=edit();t.start();at(23050);const s=t.snapshot();assert.equal(s.phase.type,'between');assert.equal(s.remainingSets,1);assert.equal(s.remainingReps,2);assert.equal(s.seconds,5);assert.equal(s.totalSeconds,26);});
test('all cue seconds are spoken once per phase; missed seconds are not queued',()=>{const {timer:t,at}=edit(),c=new Countdown();t.start();assert.equal(c.cue(t.snapshot()),5);assert.equal(c.cue(t.snapshot()),null);at(2200);assert.equal(c.cue(t.snapshot(),false),null);assert.equal(c.cue(t.snapshot()),null);at(4300);assert.equal(c.cue(t.snapshot()),1);at(7000);assert.equal(c.cue(t.snapshot()),5);t.pause();assert.equal(c.cue(t.snapshot()),null);t.start();assert.equal(c.cue(t.snapshot()),null);});
test('formats long workouts without wrapping minutes',()=>assert.equal(clock(3601),'60:01'));


test('GO and REST follow natural boundaries without repeating or announcing a skip',()=>{
 const {timer:t,at}=edit(), b=new BoundaryCues();
 b.observe(t.snapshot(),0,true);t.start();b.observe(t.snapshot(),0,true);
 at(4800);b.observe(t.snapshot(),4800,true);
 at(5000);assert.equal(b.observe(t.snapshot(),5000,true),6);
 b.consume();assert.equal(b.observe(t.snapshot(),5050,true),null);
 at(11900);b.observe(t.snapshot(),11900,true);
 at(12000);assert.equal(b.observe(t.snapshot(),12000,true),7);
 b.consume();t.skip();b.sync(t.snapshot(),12000);assert.equal(b.observe(t.snapshot(),12010,true),null);
 at(40000);assert.equal(b.observe(t.snapshot(),40000,true),null);
});
test('a boundary cue can briefly wait for audio but expires instead of playing late',()=>{
 const {timer:t,at}=edit(),b=new BoundaryCues();t.start();
 at(4900);b.observe(t.snapshot(),4900,true);
 at(5000);assert.equal(b.observe(t.snapshot(),5000,true),6);
 at(5190);assert.equal(b.observe(t.snapshot(),5190,true),6);
 at(5500);assert.equal(b.observe(t.snapshot(),5500,true),null);
});
test('without preparation the first workout starts with GO and the final workout ends with REST',()=>{
 let n=0;const t=new Timer({ready:0,work:2,rest:0,sets:1,reps:1,cool:0},()=>n),b=new BoundaryCues();
 b.observe(t.snapshot(),n,true);t.start();assert.equal(b.observe(t.snapshot(),n,true),6);b.consume();
 n=1900;b.observe(t.snapshot(),n,true);n=2000;assert.equal(b.observe(t.snapshot(),n,true),7);
 b.consume();assert.equal(b.observe(t.snapshot(),n+20,true),null);
});

test('completed plays only once after a naturally finished cooldown, not after a skip',()=>{
 let n=0;const t=new Timer({ready:0,work:2,rest:0,sets:1,reps:1,cool:5},()=>n),b=new BoundaryCues();
 t.start();
 n=1900;b.observe(t.snapshot(),n,true);
 n=2000;assert.equal(b.observe(t.snapshot(),n,true),7);b.consume();
 n=6900;b.observe(t.snapshot(),n,true);
 n=7000;assert.equal(b.observe(t.snapshot(),n,true),8);
 n+=200;assert.equal(b.observe(t.snapshot(),n,true),8);b.consume();
 n+=20;assert.equal(b.observe(t.snapshot(),n,true),null);

 t.reset();t.start();t.skip();b.sync(t.snapshot(),n); // skip work, enter cooldown
 n+=100;b.observe(t.snapshot(),n,true);
 t.skip();b.sync(t.snapshot(),n);
 assert.equal(b.observe(t.snapshot(),n+10,true),null);
});
