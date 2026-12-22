'use strict';
// Conditional single-hit damage on a completed replay's modeled, pinned worlds.
// No battle control, prediction, hidden-sheet access or game connection.
const fs=require('node:fs'),path=require('node:path');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const id=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function ordinaryHit(owner,position,actor,target,moveId,roll){
 const b=owner.clone(position);
 try{
  const a=b.p1.active[actor],t=b.p2.active[target];
  let m=b.dex.getActiveMove(moveId);
  // Restrict this diagnostic to unconditional single-hit moves with standard
  // damage. No invented success rate for misses, KOs, recoil or status.
  if(!m.exists||m.category==='Status'||!m.basePower||m.multihit||m.ohko||m.damageCallback||
     m.basePowerCallback||m.onTryMove||m.onTryHit||m.willCrit)return null;
  b.setActiveMove(m,a,t);
  b.singleEvent('ModifyType',m,null,a,t,m,m);
  b.singleEvent('ModifyMove',m,null,a,t,m,m);
  m=b.runEvent('ModifyType',a,t,m,m);
  m=b.runEvent('ModifyMove',a,t,m,m);
  if(!m)return null;
  const hit=b.runEvent('TryHit',t,a,m);
  if(hit===false||hit===null)return 0;
  m.willCrit=false;
  m.spreadHit=m.target==='allAdjacentFoes'?b.p2.active.filter(p=>p&&!p.fainted).length>1:
    m.target==='allAdjacent'&&b.getAllActive().length>2;
  b.randomizer=n=>Math.floor(n*(100-roll)/100);
  const hp=b.actions.getDamage(a,t,m,true);
  return typeof hp==='number'?hp/t.maxhp:null;
 }finally{b.destroy();}
}
function compare(owner,{scenarios,ledger,query}){
 if(!Array.isArray(query)||query.length!==3||!Array.isArray(scenarios)||scenarios.length>5)throw Error('Invalid query');
 const [a,m,t]=query.map(id),worlds=[];
 for(const [index,s] of scenarios.entries()){
  const actor=s.own.findIndex(x=>x.species===a&&x.moves.includes(m));
  const target=s.opponent.findIndex(x=>x.species===t);
  if(actor<0||target<0){worlds.push({index,status:'not_represented'});continue;}
  const pos=createPosition(owner,s,ledger,index);
  try{
   const cells={};
   // Only compare the named target's transformation. Neither other actor
   // Mega transforms, switches, uses guard or changes weather in this cell.
   for(const mode of ['before','after']){
    const b=owner.clone(pos);
    try{
     const foe=b.p2.active[target];
     if(mode==='after'&&(!s.allow_mega?.opponent||!foe.canMegaEvo||!b.actions.runMegaEvo(foe)))continue;
     const rolls=Array.from({length:16},(_,i)=>ordinaryHit(owner,b,actor,target,m,i));
     if(rolls.some(x=>x===null))continue;
     cells[mode]={form:foe.species.id,weather:b.field.weather||null,min:Math.min(...rolls),max:Math.max(...rolls)};
    }finally{b.destroy();}
   }
   worlds.push({index,status:cells.after?'paired':'no_supported_legal_transform',...cells});
  }finally{pos.destroy();}
 }
 return {query:[a,m,t],worlds,
  interpretation:'Fractions of target max HP, all 16 ordinary rolls within each assumed set, conditional on an unguarded hit. Not a KO probability; neither opponent set nor action is asserted.'};
}
module.exports={compare};
if(require.main===module){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 const owner=new Simulator(path.join(__dirname,'../out/engine/md/upstream'),'gen9championsvgc2026regmd');
 console.log(JSON.stringify(compare(owner,input)));
}
