'use strict';
// Closed one-turn diagnostic: compare expansion profiles against *every*
// usable native reply to a single specified own attack. The ordering of
// realized KOs then damage is not a utility for ranking entire battles.
const {owner,sim}=require('./strategy_eval.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const {replies,usable,classes}=require('./practice_reply_search.cjs');
const {cases}=require('./speed_risk_controls.cjs');
const set=(species,ability,moves)=>({species,ability,moves,item:'',nature:'Serious',evs:{}});
function one(key,variant,endpoint){
 const [mon,a,b]=cases[key],effect=variant?b:a;
 const scenario={own:[set('garchomp','roughskin',['dragonclaw','protect']),set('milotic','competitive',['scald','protect'])],
  opponent:[mon,set('heatran','flashfire',['earthpower','protect'])],
  bench:{opponent:[set('primarina','torrent',['moonblast','protect'])]},allow_mega:{own:false,opponent:false}};
 const ledger={turn:3,field:effect.field||{},sides:effect.tailwind?{opponent:{tailwind:effect.tailwind}}:{},
  pokemon:{opponent:{[mon.species]:effect.pokemon||{}}}};
 const pos=createPosition(owner,scenario,ledger,endpoint);
 try{
  const l=usable(pos,1,scenario),our=usable(pos,0,scenario).find(c=>c==='move 1 1, move 1 2');
  if(!our)throw Error('Fixture lacks split attack');
  const out={key,variant,endpoint,legal:l.length,eligible_positioning:l.some(c=>classes(pos,1,c).has('positioning')),
    focus_speed:pos.p2.active[0].getActionSpeed(),own_speed:pos.p1.active[0].getActionSpeed()};
  const res=new Map();
  for(const reply of l){
   pos.prng=new sim.PRNG([271,11,53,441]);const n=owner.advanceBattle(pos,[our,reply]);
   try{const ms=n.p1.pokemon;res.set(reply,[ms.filter(m=>m.fainted).length,ms.reduce((s,m)=>s+(1-m.hp/m.maxhp),0)]);}
   finally{n.destroy();}
  }
  const worse=(x,y)=>x[0]-y[0]||x[1]-y[1],worst=xs=>xs.map(c=>res.get(c)).reduce((x,y)=>worse(x,y)>0?x:y);
  out.worst=worst(l);
  for(const profile of ['expanded','lean']){
   const retained=replies(pos,l,profile==='lean'),w=worst(retained);
   out[profile]={kept:retained.length,worst:w,covers:worse(w,out.worst)===0,
    positioning:retained.some(c=>classes(pos,1,c).has('positioning'))};
  }
  return out;
 }finally{pos.destroy();}
}
function run(){return Object.keys(cases).flatMap(k=>[0,1].flatMap(v=>[0,2].map(e=>one(k,v,e))));}
module.exports={one,run};
if(require.main===module)console.log(JSON.stringify(run(),null,2));
