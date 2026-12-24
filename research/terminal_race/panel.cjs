'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),{owner,dex}=require('../../tools/strategy_eval.cjs');
const p=require('../meta_only/observed-sets.json'),data=require('../meta_only/registration-teams.json');
const id=x=>dex.toID(x),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const ev=['6afff3f6e0b5cca158bb96d1','6b0698daada8eea1c94d233d','6b16324a10f9412be58b7a34','6b175cf213afd1a6745467a2'];
function team(r){
 return r.sets.map(({family,index},i)=>{
  const s=p.species[family].sets[index],moves=s.moves.map(x=>dex.moves.get(x)),physical=moves.filter(m=>m.category==='Physical').length>moves.filter(m=>m.category==='Special').length;
  // Vary legal point distributions without falsely attributing spreads to
  // public registrations; no outcome or hidden opponent behavior read.
  const spe=[32,18,0,28,9,16][i],evs={hp:Math.min(32,34-spe),[physical?'atk':'spa']:32,spe};
  const sum=Object.values(evs).reduce((a,b)=>a+b,0);if(sum<66)evs.spd=66-sum;
  return {species:s.species,item:s.item,ability:s.ability,nature:s.nature||'Serious',moves:s.moves,evs:s.sp||evs,level:50};
 });
}
function panel(){
 const priorUsed=[],rosters=[];
 for(const event of ev){
  const rows=data.teams.filter(r=>r.event===event&&r.placing&&r.placing<=8).sort((a,b)=>hash(['terminal-race-dev-1',a.sets]).localeCompare(hash(['terminal-race-dev-1',b.sets])));
  const r=rows.find(x=>priorUsed.every(s=>x.sets.filter(s2=>s.includes(s2.family)).length<=4)&&owner.team(team(x)).valid);
  if(!r)throw Error('Development panel roster unavailable');
  priorUsed.push(r.sets.map(s=>s.family));rosters.push({event,placing:r.placing,id:'terminal-dev-'+(rosters.length+1),refs:r.sets,team:team(r)});
 }
 return {schema:'terminal-race-dev-1',seeds:[29047,34171],policyRefs:['actor','independent'],rosters};
}
if(require.main===module)process.stdout.write(JSON.stringify(panel(),null,2)+'\n');
module.exports={panel};
