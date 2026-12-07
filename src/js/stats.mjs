const monthInfo=now=>{
 const d=new Date(now),y=d.getFullYear(),m=d.getMonth();
 return {y,m,key:y+'-'+String(m+1).padStart(2,'0'),today:d.getDate(),
  start:+new Date(y,m,1),size:new Date(y,m+1,0).getDate()};
};

export class MonthlyStats{
 constructor(read,write,now=Date.now()){
  this.write=write;this.info=monthInfo(now);this.lastFlush=now;this.dirty=false;this.saved=true;
  const stored=read();
  this.days=Array.from({length:this.info.size},(_,i)=>{
   const n=stored?.month===this.info.key?stored?.days?.[i]:0;
   return Number.isFinite(n)&&n>=0?n:0;
  });
  if(stored&&stored.month!==this.info.key){this.dirty=true;this.flush(now,true);}
 }
 roll(now){
  const info=monthInfo(now);
  if(info.key===this.info.key){this.info.today=info.today;return;}
  this.info=info;this.days=Array(info.size).fill(0);this.dirty=true;
  // Replace the only stored record, never archive a previous month.
  this.flush(now,true);
 }
 record(phases,from,to,origin,now){
  this.roll(now);
  const {y,m,start}=this.info;
  for(const p of phases){
   if(p.start>=to)break;
   if(p.type!=='work'||p.end<=from)continue;
   let a=Math.max(start,origin+Math.max(from,p.start));
   const b=Math.min(now,origin+Math.min(to,p.end));
   while(a<b){
    const day=new Date(a).getDate(),end=Math.min(b,+new Date(y,m,day+1));
    this.days[day-1]+=end-a;this.dirty=true;a=end;
   }
  }
 }
 flush(now=Date.now(),force=false){
  if(!this.dirty||(!force&&now>=this.lastFlush&&now-this.lastFlush<1000))return;
  this.lastFlush=now;
  this.saved=this.write({month:this.info.key,days:this.days.slice()});
  this.dirty=!this.saved;
 }
 summary(now=Date.now()){
  this.roll(now);
  const {y,m,size,today}=this.info, offset=(new Date(y,m,1).getDay()+6)%7, weeks=[];
  let total=0;
  for(let i=0;i<offset+size;i+=7){
   const days=Array.from({length:7},(_,j)=>{
    const day=i+j-offset+1;
    return day<1||day>size?null:{day,ms:day>today?null:this.days[day-1],today:day===today};
   });
   const elapsed=days.filter(d=>d?.ms!=null);
   const sum=elapsed.reduce((a,d)=>a+d.ms,0);
   total+=sum;weeks.push({days,total:elapsed.length?sum:null,average:elapsed.length?sum/elapsed.length:null});
  }
  return {month:new Date(y,m,1),weeks,total,average:total/today,saved:this.saved};
 }
}
