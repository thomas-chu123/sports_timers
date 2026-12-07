import test from 'node:test';
import assert from 'node:assert/strict';
import {MonthlyStats} from '../src/js/stats.mjs';
import {Timer} from '../src/js/timer.mjs';

const when=(day,h=12,m=0,s=0)=>+new Date(2026,11,day,h,m,s);
const workouts={ready:3,work:5,rest:3,reps:2,sets:2,between:4,cool:3};
function fixture(now,stored=null,config=workouts){
 let data=stored,t=now;
 const log=new MonthlyStats(()=>data,next=>{data=next;return true;},t);
 const timer=new Timer(config,()=>t,(...args)=>log.record(...args));
 return {log,timer,advance:n=>{t+=n;return timer.snapshot();},flush:()=>log.flush(t,true),read:()=>data};
}
test('credits only time spent in work; pauses, skips, repeated renders and reset never overcount',()=>{
 const {log,timer,advance,flush,read}=fixture(when(7));
 timer.start();
 advance(3000); // ready not counted
 advance(2000);timer.pause();advance(40000);timer.start();
 advance(1000);advance(0);timer.skip(); // skip the remaining 2s of work
 advance(3000); // rest
 advance(4000);timer.snapshot(); // second work
 flush();timer.reset();
 timer.start();advance(3000);advance(1200);flush(); // another partial workout on the same day
 assert.equal(read().days[6],8200);
 const s=log.summary(when(7));assert.equal(s.total,8200);
 assert.equal(s.average,8200/7);
 assert.equal(s.weeks[0].average,0);
 assert.equal(s.weeks[1].average,8200); // Monday only so far
 assert.equal(s.weeks[2].average,null);
});
test('natural catch-up credits work from both sets but not cooldown or set breaks',()=>{
 const {timer,advance,flush,read}=fixture(when(7));
 timer.start();
 assert.equal(advance(36000).mode,'done');
 flush();assert.equal(read().days[6],20000);
});
test('splits at local midnight, including a two-day interval whose observation was deferred',()=>{
 const {timer,advance,flush,read}=fixture(when(7,23,59,58),null,{ready:0,work:6,reps:1,sets:1,cool:0});
 timer.start();advance(6000);flush();
 assert.equal(read().days[6],2000);assert.equal(read().days[7],4000);
});
test('month rollover discards the previous month but saves the remainder of a workout',()=>{
 const {timer,advance,flush,read}=fixture(when(31,23,59,58),{month:'2026-12',days:[83000]},{ready:0,work:5,reps:1,sets:1,cool:0});
 timer.start();advance(5000);flush();
 assert.equal(read().month,'2027-01');assert.equal(read().days[0],3000);assert.equal(read().days[30],0);
 const next=new MonthlyStats(read,()=>true,+new Date(2027,0,2));assert.equal(next.summary(+new Date(2027,0,2)).average,1500);
 const reopened=fixture(+new Date(2027,0,2),{month:'2026-12',days:[15000]});
 assert.equal(reopened.read().month,'2027-01');assert.equal(reopened.read().days[0],0);
});
test('storage failure is reported, and the in-memory total remains visible',()=>{
 const now=when(7),log=new MonthlyStats(()=>null,()=>false,now);
 log.record([{type:'work',start:0,end:2000}],0,2000,now,now+2000);log.flush(now+2000);
 const result=log.summary(now+2000);assert.equal(result.saved,false);assert.equal(result.total,2000);
});
