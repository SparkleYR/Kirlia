'use strict';
// Offline synthetic ordering check only. No hidden sets, live input or controls.
const assert = require('node:assert/strict');
const path = require('node:path');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const owner=new Simulator(path.resolve(__dirname,'../out/engine/md/upstream'),'gen9championsvgc2026regmd');
const dex=owner.sim.Dex.mod('champions');
const row=(species,moves,ability,item='',nature='Serious',evs={})=>({species,moves,ability,item,nature,evs});
const effect=(id,remaining)=>({id,remaining});
const grass=effect('grassyterrain',[5,5]);
function inspect(scenario,ledger,commands,seed=[17,202,3,4]){
  const b=createPosition(owner,scenario,ledger); let next;
  try{
    b.prng=new owner.sim.PRNG(seed);
    const stats=b.sides.flatMap(side=>side.active.map(m=>({species:m.species.id,raw:m.storedStats.spe,speed:m.getStat('spe'),order:m.getActionSpeed(),item:m.item,ability:m.ability})));
    const tr=b.field.pseudoWeather.trickroom?.duration??0;
    const legal=commands.map((c,i)=>owner.legal(b,i).includes(c));
    assert.deepEqual(legal,[true,true]);
    next=owner.advanceBattle(b,commands);
    const lines=next.log.slice(b.log.length);
    const moves=lines.filter(l=>l.startsWith('|move|')).map(l=>({actor:l.split('|')[2].split(': ')[1],move:l.split('|')[3]}));
    const events=lines.filter(l=>/^\|(?:-activate|-mega|-fieldend|faint)\|/.test(l));
    const after=next.sides.flatMap(side=>side.pokemon.map(m=>({species:m.species.id,speed:m.getStat('spe'),hp:m.hp})));
    return {tr,stats,moves,events,after};
  } finally{ next?.destroy(); b.destroy(); }
}
function first(item,points,mega,nature='Serious',menceNature='Serious',mencePoints=27,itemActive=true){
  const scenario={own:[row('salamence',['dragonclaw'],'intimidate','salamencite',menceNature,{spe:mencePoints}),row('rillaboom',['protect'],'grassysurge')],
    opponent:[row('regidrago',['dragonenergy'],'dragonsmaw',item,nature,{spe:points}),row('farigiraf',['helpinghand'],'armortail')]};
  const result=inspect(scenario,{turn:1,field:{terrain:grass},pokemon:{opponent:{regidrago:{item_active:itemActive}}}},[`${mega?'move 1 1 mega':'move 1 1'}, move 1`,'move 1, move 1 -1']);
  return {item,points,mega,nature,menceNature,mencePoints,itemActive,...result};
}
function fifth({tr=2,sand=true,ability='sandrush',item='focussash',nature='Serious',points=32,tyranitarNature='Serious',boosts={},status='',tyranitarBoosts={},tyranitarStatus='',seed=[17,202,3,4]}={}){
  const scenario={own:[row('primarina',['moonblast'],'liquidvoice'),row('rillaboom',['protect'],'grassysurge')],
    opponent:[row('excadrill',['ironhead'],ability,item,nature,{spe:points}),row('tyranitarmega',['knockoff'],'sandstream','tyranitarite',tyranitarNature)],allow_mega:{opponent:false}};
  const ledger={turn:5,field:{terrain:effect('grassyterrain',[1,1]),...(sand?{weather:effect('sandstorm',[2,5])}:{}),...(tr?{trickroom:effect('trickroom',[tr,tr])}:{})},
    pokemon:{opponent:{excadrill:{boosts,status},tyranitarmega:{boosts:tyranitarBoosts,status:tyranitarStatus}}}};
  return inspect(scenario,ledger,['move 1 2, move 1','move 1 1, move 1 2'],seed);
}
function priority(name){return dex.moves.get(name).priority;}
function selectedOrder(result,names){return result.moves.filter(x=>names.includes(x.move)).map(x=>x.move);}
function check(){
 const a=[first('lifeorb',32,true),first('lifeorb',32,true,'Timid'),first('choicescarf',6,false),first('choicescarf',6,true),first('choicescarf',11,true),first('choicescarf',12,true),first('choicescarf',20,true,'Serious','Timid',32),first('choicescarf',26,true,'Serious','Timid',32),first('choicescarf',27,true,'Serious','Timid',32),first('choicescarf',32,true,'Serious','Serious',27,false)];
 const opts={base:{},tr1:{tr:1},noTr:{tr:0},noSand:{sand:false},moldBreaker:{ability:'moldbreaker',nature:'Brave',points:0},sandForce:{ability:'sandforce',nature:'Brave',points:0},
  noTrSlowTtar:{tr:0,tyranitarBoosts:{spe:-1}},slowDrill:{ability:'moldbreaker',item:'ironball',nature:'Brave',points:0},sandRushSlowDrill:{item:'ironball',nature:'Brave',points:0},paralyzedDrill:{status:'par',nature:'Brave',points:0},
  slowDrillBoostedDown:{nature:'Serious',points:0,boosts:{spe:-4}}, slowDrillUnboosted:{ability:'moldbreaker',nature:'Brave',points:0,boosts:{spe:-1}}};
 const fifths=Object.fromEntries(Object.entries(opts).map(([id,o])=>[id,fifth(o)]));
 const availability=Object.fromEntries(['choicescarf','quickclaw','ironball','roomservice','laggingtail','focussash'].map(id=>[id,{exists:dex.items.get(id).exists,isNonstandard:dex.items.get(id).isNonstandard}]));
 const qc=[];
 if(availability.quickclaw.exists&&!availability.quickclaw.isNonstandard){
   for(let s=1;s<=32;s++){
      const r=fifth({item:'quickclaw',seed:[17,202,s*983,4]});const activated=r.events.some(e=>e.includes('Quick Claw'));
      if(r.moves.some(x=>x.move==='Moonblast')&&!qc.some(x=>x.activated===activated))qc.push({seed:s,activated,...r});
      if(qc.length===2)break;
   }
 }
 return {simulator:owner.runtime.revision,priority:Object.fromEntries(['helpinghand','dragonenergy','dragonclaw','ironhead','moonblast','knockoff','protect','grassyglide'].map(m=>[m,priority(m)])),availability,first:a,fifth:fifths,quickclaw:qc};
}
module.exports={check,selectedOrder};
if(require.main===module){ console.log(JSON.stringify(check(),null,2)); }
