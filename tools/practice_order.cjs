'use strict';
// Standalone synthetic practice mechanics checks. No phone, live match,
// private journal, arbitrary-position API, forecast model, or hidden-sheet input.
const path=require('node:path');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const owner=new Simulator(path.resolve(__dirname,'../out/engine/md/upstream'),'gen9championsvgc2026regmd');
const row=(species,moves,ability,item='',nature='Serious',evs={})=>({species,moves,ability,item,nature,evs});
function execute(scenario,ledger,pair,seed){
 const b=createPosition(owner,scenario,ledger);let next;
 try {
  b.prng=new owner.sim.PRNG([17,29,seed*73+3,4]);
  if(pair.some((c,i)=>!owner.legal(b,i).includes(c)))throw Error('Illegal offline control '+JSON.stringify(pair)+' '+JSON.stringify(pair.map((c,i)=>owner.legal(b,i))));
  const speeds=b.sides.map(s=>s.active.map(m=>({actor:m.species.id,speed:m.getStat('spe'),actionSpeed:m.getActionSpeed()})));
  next=owner.advanceBattle(b,pair);
  const lines=next.log.slice(b.log.length);
  return {speeds,moves:lines.filter(l=>l.startsWith('|move|')).map(l=>l.split('|').slice(2,4)),flinches:lines.filter(l=>l.startsWith('|cant|')&&l.includes('|flinch')),
    hp:next.sides.map(s=>s.active.map(m=>m?.hp??0)),events:lines.filter(l=>l.startsWith('|-activate|')||l.startsWith('|faint|'))};
 }finally{next?.destroy();b.destroy();}
}
function speedControl({scarf=false,paralyzed=false,room=false,itemActive=true,seed=1}={}){
 const scenario={own:[row('salamencemega',['dragonclaw'],'aerilate','salamencite','Timid',{spe:32,atk:32,hp:2}),row('heatran',['protect'],'flashfire')],
 opponent:[row('garchomp',['dragonclaw'],'roughskin',scarf?'choicescarf':'','Jolly',{spe:32,atk:32,hp:2}),row('milotic',['protect'],'competitive')],allow_mega:{own:false,opponent:false}};
 const ledger={turn:4,field:room?{trickroom:{id:'trickroom',remaining:[3,3]}}:{},pokemon:{opponent:{garchomp:{item_active:itemActive,status:paralyzed?'par':''}}}};
 return execute(scenario,ledger,['move 1 1, move 1','move 1 1, move 1'],seed);
}
function priorityControl({glide=true,grass=true,fresh=true,protect=false,ownGuard=false,hp=.12,seed=1}={}){
 const scenario={own:[row('rillaboom',['grassyglide','highhorsepower','protect'],'overgrow','','Adamant',{atk:32,hp:32,spe:2}),row('heatran',['protect'],'flashfire')],
 opponent:[row('froslassmega',['blizzard','protect'],'snowwarning','froslassite','Timid',{spa:32,spe:32,hp:2}),row('sneasler',['fakeout','closecombat'],'unburden','','Jolly',{atk:32,spe:32,hp:2})],allow_mega:{own:false,opponent:false}};
 const ledger={turn:2,field:grass?{terrain:{id:'grassyterrain',remaining:[3,3]},weather:{id:'snowscape',remaining:[3,3]}}:{weather:{id:'snowscape',remaining:[3,3]}},
 pokemon:{own:{rillaboom:{hp}},opponent:{froslassmega:{hp:.08},sneasler:{active_turns:fresh?0:1}}}};
 return execute(scenario,ledger,[ownGuard?'move 3, move 1':glide?'move 1 1, move 1':'move 2 2, move 1',(protect?'move 2':'move 1')+', '+(fresh?'move 1 1':'move 2 1')],seed);
}
function check(){
 const speed=Object.fromEntries(Object.entries({ordinary:{},scarf:{scarf:true},scarfInactive:{scarf:true,itemActive:false},scarfParalyzed:{scarf:true,paralyzed:true},scarfRoom:{scarf:true,room:true}}).map(([k,v])=>[k,speedControl(v)]));
 const priority=Object.fromEntries(Object.entries({freshFakeOut:{},survivedFakeOut:{hp:.45},expiredFakeOut:{fresh:false},expiredNoGrass:{fresh:false,grass:false},expiredGround:{fresh:false,glide:false},guardedTarget:{fresh:false,protect:true},ownGuard:{ownGuard:true}}).map(([k,v])=>[k,priorityControl(v)]));
 return {simulator:owner.runtime.revision,speed,priority};
}
module.exports={check,speedControl,priorityControl};
if(require.main===module)console.log(JSON.stringify(check(),null,2));
