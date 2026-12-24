'use strict';
const {split:oldSplit,six}=require('../meta_belief/split.cjs');
const {rosterKey}=require('../meta_belief/belief.cjs');
const p=require('./protocol.json');
const account=r=>r.playerKey,signature=r=>rosterKey(r.sets);
function remove(rows,held,strict){const a=new Set(held.map(account)),s=new Set(held.map(signature)),v=new Set(held.map(six));return rows.filter(r=>!a.has(account(r))&&!s.has(signature(r))&&(!strict||!v.has(six(r))));}
function split(prior,data,strict=false){
 const old=oldSplit(prior,data);
 const dates=r=>prior.events[r.event].date;
 const t0=data.teams.filter(r=>p.test_dates.includes(dates(r))),test=remove(t0,old.panel,true);
 const c0=data.teams.filter(r=>p.cal_dates.includes(dates(r))),cal=remove(c0,[...test,...old.panel],strict);
 const train0=data.teams.filter(r=>dates(r)<p.train_before),train=remove(train0,[...test,...c0,...old.panel],strict);
 const testEvents=Array.from(new Set(test.map(x=>x.event))).sort(),seen=new Set(),sixes=new Set(),panel=[];
 for(const e of testEvents){
  const rows=test.filter(r=>r.event===e&&r.placing!=null).sort((a,b)=>a.placing-b.placing||a.playerKey.localeCompare(b.playerKey));let n=0;
  for(const r of rows){if(seen.has(r.playerKey)||sixes.has(six(r)))continue;seen.add(r.playerKey);sixes.add(six(r));panel.push(r);if(++n===2)break;}
  if(n!==2)throw Error('insufficient new top rosters');
 }
 return {train,cal,test,panel,testEvents,removed:{train:train0.length-train.length,cal:c0.length-cal.length,test:t0.length-test.length},oldPanelOverlap:panel.filter(r=>old.panel.some(o=>account(o)===account(r)||six(o)===six(r))).length};
}
module.exports={split};
