'use strict';
// Standalone practice only. Native labelled game is the oracle; projection
// may read only the tested seat's team and the spectator prefix.
const test=require('node:test'),assert=require('node:assert/strict');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs');
const {publicLines}=require('../../tools/offline_arena.cjs');
const {buildSample,correctForecast}=require('../../tools/recovery_projection.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const mon=(species,ability,moves,item='')=>({species,ability,moves,item,level:50,nature:'Serious',evs:{hp:32,spe:32,atk:2}});
const grass=mon('Rillaboom','Grassy Surge',['protect','grassyglide']);
const salamence=mon('Salamence','Intimidate',['protect','hypervoice'],'Salamencite');
const snee=mon('Sneasler','Unburden',['fakeout','direclaw','closecombat','protect'],'Psychic Seed');
const garde=mon('Gardevoir','Synchronize',['protect','hypervoice'],'Gardevoirite');
const indeedee=mon('Indeedee-F','Psychic Surge',['protect','followme']);
const filler=[mon('Vaporeon','Water Absorb',['protect']),mon('Heatran','Flash Fire',['protect']),
 mon('Milotic','Competitive',['protect']),mon('Scizor','Technician',['protect'])];
const teams=[[grass,salamence,...filler],[snee,garde,indeedee,...filler.slice(0,3)]];
const profiles=[['362d','out/engine/md/upstream','baseline'],['7aa','out/engine/md-live/upstream','live-md']];
function step(b,commands){
 for(const [i,c] of commands.entries())assert.equal(b.choose('p'+(i+1),c),true,b.sides[i].choice.error);
}
for(const [pin,dir,profile] of profiles)test(pin+': terrain replacement, other-slot re-entry, current seed and priority agree with native',()=>{
 const engine=new Simulator(dir,'gen9championsvgc2026regmd',profile);
 const b=new engine.sim.Battle({formatid:engine.format().id,seed:[41,7,9,12],send(){},
  p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])}});
 try{
  step(b,['team 1234','team 1234']);
  assert.equal(b.field.terrain,'grassyterrain');
  step(b,['move 1, move 1 mega','move 3 1, move 1 mega']);
  assert.equal(b.p1.active[1].species.id,'salamencemega');
  assert.equal(b.p2.active[1].species.id,'gardevoirmega');
  assert.equal(b.p2.active[0].boosts.atk,-1);
  step(b,['move 1, move 1','switch 3, move 1']);
  assert.equal(b.field.terrain,'psychicterrain');
  step(b,['move 1, move 1','move 1, switch 3']);
  const native=b.p2.active[1];assert.equal(native.species.id,'sneasler');assert.equal(native.activeMoveActions,0);
  assert.equal(native.boosts.atk,0);assert.equal(native.boosts.def,0);assert.equal(native.boosts.spd,1);
  assert.equal(native.item,'');assert.ok(native.volatiles.unburden);
  const log=publicLines(b);
  for(let i=0;i<2;i++){
   const sides=[];sides[i]=b.sides[i];Object.defineProperty(sides,1-i,{get(){throw Error('private side read');}});
   const {sample:s,unsupported}=buildSample({b:{sides,dex:b.dex},i,ownTeam:teams[i],revision:b.turn,lines:log});
   assert.equal(unsupported,null);const which=i?'own':'opponent',seen=s.ledger.pokemon[which].sneasler;
   assert.equal(s.ledger.field.terrain.id,'psychicterrain');assert.equal(seen.active_turns,0);
   assert.equal(seen.boosts.atk||0,0);assert.equal(seen.boosts.spd,1);assert.ok(seen.volatiles.itemlost);
   if(!i){
    const req={joint:true,scenarios:[structuredClone(s.scenario)],ledger:structuredClone(s.ledger)};
    Object.assign(req.ledger.pokemon.opponent.sneasler,{active_turns:2,last_move:'closecombat',last_move_turn:1});
    const fixed=correctForecast(req,s);assert.ok(fixed);
    assert.equal(fixed.ledger.pokemon.opponent.sneasler.last_move,null);
    assert.equal(fixed.ledger.pokemon.opponent.sneasler.last_move_turn,undefined);
    assert.ok(fixed.scenarios[0].opponent[1].moves.includes('closecombat')); // repertoire != lock
   }
   for(const ability of ['unburden','poisontouch']){
    const sc=structuredClone(s.scenario),row=sc[which][1];Object.assign(row,{ability,moves:snee.moves,evs:snee.evs,nature:snee.nature});
    const w=createPosition(engine,sc,s.ledger);try{
     const m=w.sides[i?0:1].active[1];assert.equal(m.activeMoveActions,0);
     assert.equal(m.boosts.spd,native.boosts.spd);assert.equal(w.field.terrain,b.field.terrain);
     assert.equal(m.getStat('spe'),native.getStat('spe')/(ability==='unburden'?1:2));
    }finally{w.destroy();}
   }
  }
  const t=b.log.length;
  step(b,['move 2 2, move 1','move 2, move 1 1']);
  const block=b.log.slice(t);
  assert.ok(block.some(l=>l.startsWith('|-activate|p1a: Rillaboom|move: Psychic Terrain')),block.join('\n'));
  assert.ok(!block.some(l=>l.includes('|cant|p1a: Rillaboom|flinch')));
  assert.ok(block.some(l=>l.startsWith('|move|p1a: Rillaboom|Grassy Glide|p2a: Indeedee')));
  const next=b.log.length;step(b,['move 2 2, move 1','move 2, move 2 2']);
  const order=b.log.slice(next).filter(l=>l.startsWith('|move|')).map(l=>l.split('|')[3]);
  assert.ok(order.indexOf('Dire Claw')>=0&&order.indexOf('Grassy Glide')>order.indexOf('Dire Claw'),order);
 }finally{b.destroy();}
});
