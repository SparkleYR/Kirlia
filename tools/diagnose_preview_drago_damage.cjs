'use strict';
// Controlled hypothetical native simulator bounds, not a retail/cartridge result
// or a reconstruction of a hidden opposing set.
const assert = require('node:assert/strict');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const sheet=require('../src/python/kirlia/resources/md-practice.json');
const owner=new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');
const id=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
const own=Object.fromEntries(sheet.sets.map(s=>[id(s.name),{species:id(s.name),item:s.item,
 ability:s.ability,nature:s.nature,moves:s.moves.map(id),evs:Object.fromEntries(['hp','atk','def','spa','spd','spe'].map((k,i)=>[k,s.points[i]]))}]));
function damage(b,targetSlot,hh,roll){
 const work=owner.clone(b);
 try {
  const source=work.p2.active[0],target=work.p1.active[targetSlot];
  if(hh) assert.ok(source.addVolatile('helpinghand',work.p2.active[1]));
  let move=work.dex.getActiveMove('dragonenergy');
  work.setActiveMove(move,source,target);
  work.singleEvent('ModifyType',move,null,source,target,move,move);
  work.singleEvent('ModifyMove',move,null,source,target,move,move);
  move=work.runEvent('ModifyType',source,target,move,move);
  move=work.runEvent('ModifyMove',source,target,move,move);
  if(target.runImmunity(move.type,false)===false) return 0;
  move.willCrit=false;
  move.spreadHit=true;
  work.randomizer=x=>Math.floor(x*(100-roll)/100);
  return Number(work.actions.getDamage(source,target,move,true))||0;
 }finally{work.destroy();}
}
const leads=[['salamence','rillaboom'],['primarina','rillaboom'],['primarina','salamence'],['primarina','heatran'],['primarina','incineroar']];
for(const [nature,item] of [['Timid','Choice Scarf'],['Modest','Choice Scarf'],['Timid',''],['Modest','']]){
 for(const lead of leads){
  const b=createPosition(owner,{own:lead.map(k=>own[k]),opponent:[
   {species:'regidrago',item,ability:"Dragon's Maw",nature,evs:{hp:2,spa:32,spe:32},moves:['dragonenergy']},
   {species:'farigiraf',ability:'Armor Tail',nature:'Serious',moves:['helpinghand','protect']}
  ]},{turn:1,field:lead.includes('rillaboom')?{terrain:{id:'grassyterrain',remaining:[5,5]}}:{}});
  try{
   const mence=b.p1.active.find(p=>p.species.id==='salamence');
   if(mence) {
    b.actions.runMegaEvo(mence);
    assert.equal(mence.species.id,'salamencemega');
    assert.equal(mence.maxhp,172);
   }
   const attacker=b.p2.active[0];
   const speed=attacker.getActionSpeed();
   const targets=b.p1.active.map((t,i)=>({mon:t.species.id,maxhp:t.maxhp,speed:t.getActionSpeed(),
     without_hh:[damage(b,i,false,15),damage(b,i,false,0)],
     with_hh:[damage(b,i,true,15),damage(b,i,true,0)]}));
   assert.ok(targets.every(t=>t.mon!=='primarina'||t.with_hh.every(n=>n===0)));
   console.log(JSON.stringify({nature,item:item||'none',attacker_speed:speed,targets}));
  }finally{b.destroy();}
 }
}
