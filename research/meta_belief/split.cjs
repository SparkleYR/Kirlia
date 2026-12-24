'use strict';
const {rosterKey}=require('./belief.cjs');
const six=r=>r.sets.map(x=>x.family).sort().join('|');
function split(prior,data,strict=false){
 const events=Object.keys(prior.events).sort((a,b)=>prior.events[b].date.localeCompare(prior.events[a].date)||a.localeCompare(b)),[testEvents,calEvents]=[events.slice(0,3),events.slice(3,7)];
 const rows=data.teams,test=rows.filter(r=>testEvents.includes(r.event)),cal0=rows.filter(r=>calEvents.includes(r.event));
 const exclude=(target,held)=>{
  const players=new Set(held.map(x=>x.playerKey)),sig=new Set(held.map(x=>rosterKey(x.sets))),sixes=new Set(held.map(six));
  return target.filter(r=>!players.has(r.playerKey)&&!sig.has(rosterKey(r.sets))&&(!strict||!sixes.has(six(r))));
 };
 const cal=exclude(cal0,test),train=exclude(rows.filter(r=>!testEvents.includes(r.event)&&!calEvents.includes(r.event)),[...test,...cal0]);
 // Independent of source coverage; preserve two high placers even if both
 // play the same six; report this clustering rather than game-level CI.
 const panel=[],seen=new Set();
 for(const e of testEvents){
  const top=test.filter(x=>x.event===e&&x.placing!==null).sort((a,b)=>a.placing-b.placing||a.playerKey.localeCompare(b.playerKey));let n=0;
  for(const r of top){if(seen.has(r.playerKey))continue;seen.add(r.playerKey);panel.push(r);if(++n===2)break;}
  if(n!==2)throw Error('insufficient test roster');
 }
 return {testEvents,calEvents,test,cal,train,panel,removed:{cal:cal0.length-cal.length,train:rows.length-test.length-cal0.length-train.length}};
}
module.exports={split,six};
