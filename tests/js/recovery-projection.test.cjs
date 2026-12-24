'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {owner,sim,step}=require('../../tools/strategy_eval.cjs');
const {createPosition}=require('../../src/python/kirlia/simulator/live-model.cjs');
const {publicLines}=require('../../tools/offline_arena.cjs');
const {buildSample,reduce,normalize,menuPub,correctForecast}=require('../../tools/recovery_projection.cjs');
const dex=sim.Dex.mod('champions');
const mk=(species,item='',ability='No Ability',moves=['protect'])=>({species,item,ability,nature:'Serious',evs:{hp:32,spe:32,atk:2},moves});
const fill=[mk('Primarina','','Liquid Voice'),mk('Garchomp','','Rough Skin'),mk('Milotic','','Competitive'),mk('Rillaboom','','Grassy Surge')];
const team=(a,b)=>[a,b,...fill.filter(x=>![a.species,b.species].includes(x.species)),mk('Torkoal','','Drought'),mk('Dragonite','','Multiscale')].slice(0,6);
const A=team(mk('Sneasler','White Herb','Unburden'),mk('Heatran','','Flash Fire'));
const B=team(mk('Incineroar','','Intimidate'),mk('Gardevoir','','Trace'));
function battle(a,b){
 const x=new sim.Battle({formatid:owner.format().id,seed:[1,2,3,4],send(){},p1:{name:'A',team:structuredClone(a)},p2:{name:'B',team:structuredClone(b)}});
 step(x,['team 1234','team 1234']);return x;
}
function project(b,i,team,lines=publicLines(b)){
 // Poison the unowned Side getter: no private opponent native state can enter.
 const sides=[];sides[i]=b.sides[i];Object.defineProperty(sides,1-i,{get(){throw Error('Unowned native Side read');}});
 return buildSample({b:{dex:b.dex,sides},i,ownTeam:team,revision:7,lines});
}
test('native one-turn public state preserves revealed White Herb, conditional Unburden and Magic Room ticks in both seats',()=>{
 const b=battle(A,B);try{
  assert.equal(b.p1.active[0].item,'');assert.ok(b.p1.active[0].volatiles.unburden);
  b.field.addPseudoWeather('magicroom',b.p2.active[1]);step(b,['move 1, move 1','move 1, move 1']);
  assert.equal(b.field.pseudoWeather.magicroom.duration,4);assert.equal(b.p1.active[0].getStat('spe'),344);
  for(const i of [0,1]){
   const {sample}=project(b,i,i?B:A);const which=i?'opponent':'own';
   assert.deepEqual(sample.ledger.field.magicroom.remaining,[4,4]);
   assert.ok(sample.ledger.pokemon[which].sneasler.volatiles.itemlost);
   assert.equal(sample.ledger.pokemon[which].sneasler.boosts.atk??0,0);
   for(const ability of ['unburden','poisontouch']){
    const sc=structuredClone(sample.scenario);sc[which].find(m=>m.species==='sneasler').ability=ability;
    const w=createPosition(owner,sc,sample.ledger);try{assert.equal(w.field.pseudoWeather.magicroom.duration,4);
     assert.equal(w.sides[i?1:0].active.find(m=>m.species.id==='sneasler').getStat('spe'),ability==='unburden'?344:172);
    }finally{w.destroy();}
   }
  }
 }finally{b.destroy();}
});
test('native Commander link and +2 stages hydrate exactly once in both viewers',()=>{
 const K=team(mk('Dondozo','','Unaware'),mk('Tatsugiri','','Commander'));
 const b=battle(K,B);try{
  assert.ok(b.p1.active[0].volatiles.commanded);assert.ok(b.p1.active[1].volatiles.commanding);
  const trueBoosts={...b.p1.active[0].boosts};
  for(const i of [0,1]){
   const {sample}=project(b,i,i?B:K);const key=i?'opponent':'own';
   assert.equal(sample.ledger.interactions[key].host,'dondozo');
   const w=createPosition(owner,sample.scenario,sample.ledger);
   try{
    const s=w.sides[i?1:0];assert.ok(s.active[1].volatiles.commanding);assert.ok(s.active[0].volatiles.commanded);
    assert.deepEqual(s.active[0].boosts,trueBoosts);
    assert.ok(owner.legal(w,i?1:0).every(c=>c.endsWith('pass')));
   }finally{w.destroy();}
  }
 }finally{b.destroy();}
});
test('native Ally Switch preserves slots and HP; dual HP protocol compatibility is explicit',()=>{
 const K=team(mk('Alakazam','','Inner Focus',['protect','allyswitch']),mk('Gengar','','Cursed Body'));
 const b=battle(B,K);try{
  assert.ok(owner.legal(b,1).includes('move 2, move 1'));
  step(b,['move 1, move 1','move 2, move 1']);
  assert.equal(b.p2.active[0].species.id,'gengar');assert.equal(b.p2.active[1].species.id,'alakazam');
  const log=publicLines(b);assert.ok(log.some(l=>l.startsWith('|swap|')));
  // Combined HP syntax is compatibility-only: native Pain Split generally
  // produces two individual updates. Inject exact public fractions in this fixture.
  const augmented=[...log,'|-sethp|p2a: Gengar|50/100|p2b: Alakazam|25/100'];
  const {sample,pub}=project(b,0,B,augmented);
  assert.deepEqual(sample.scenario.opponent.map(m=>m.species),['gengar','alakazam']);
  assert.equal(sample.ledger.pokemon.opponent.gengar.hp,.5);assert.equal(sample.ledger.pokemon.opponent.alakazam.hp,.25);
  assert.equal(pub.active.p2b.hp,'25/100');
  const own=project(b,1,K);
  assert.deepEqual(own.sample.scenario.own.map(m=>m.species),['gengar','alakazam']);
  assert.throws(()=>normalize(['|split|p1']),/spectator/);
 }finally{b.destroy();}
});
test('actual own Illusion target uses known own identity only, not hidden enemy identity',()=>{
 const K=team(mk('Zoroark-Hisui','','Illusion'),mk('Farigiraf','','Armor Tail',['protect','helpinghand']));
 const b=battle(K,B);try{
  assert.ok(b.p1.active[0].illusion);
  const z=project(b,0,K),matched=menuPub(b.p1,z.pub);
  assert.notEqual(z.pub.active.p1a.species,'Zoroark-Hisui');
  assert.equal(matched.active.p1a.species,'Zoroark-Hisui');
  assert.deepEqual(matched.active.p2a,z.pub.active.p2a);
  assert.ok(owner.legal(b,0).some(c=>c.includes('move 2 -1')));
 }finally{b.destroy();}
});
test('explicit form/field-setter evidence and exact timers; hidden extender stays interval',()=>{
 const lines=['|switch|p2a: R|Rillaboom, L50|100/100','|-item|p2a: R|Terrain Extender','|-fieldstart|move: Grassy Terrain|[from] ability: Grassy Surge|[of] p2a: R',
  '|switch|p2b: N|Ninetales-Alola, L50|100/100','|-weather|Snow|[from] ability: Snow Warning|[of] p2b: N',
  '|turn|1','|-fieldstart|move: Trick Room','|-sidestart|p2: Opponent|move: Tailwind','|upkeep','|turn|2'];
 const v=reduce(dex,lines,0,A);
 assert.deepEqual(v.field.terrain.remaining,[7,7]);assert.equal(v.records.p2.ninetalesalola.ability,'snowwarning');
 assert.deepEqual(v.field.trickroom.remaining,[4,4]);assert.deepEqual(v.sides.opponent.tailwind.remaining,[3,3]);
 assert.deepEqual(reduce(dex,lines.filter(x=>!x.startsWith('|-item')),0,A).field.terrain.remaining,[4,7]);
 const later=[...lines,'|-fieldend|move: Grassy Terrain','|-fieldstart|move: Magic Room','|-fieldstart|move: Grassy Terrain|[from] ability: Grassy Surge|[of] p2a: R','|-fieldend|move: Trick Room','|-sideend|p2: Opponent|move: Tailwind'];
 const x=reduce(dex,later,0,A);assert.deepEqual(x.field.terrain.remaining,[5,5]);assert.equal(x.field.trickroom,undefined);assert.equal(x.sides.opponent.tailwind,undefined);
});
test('observed held item loss does not survive re-entry, regain, suppression or copied ability',()=>{
 const prefix=['|switch|p2a: N|Sneasler, L50|100/100','|switch|p1a: R|Rillaboom, L50|100/100','|turn|1','|-enditem|p2a: N|White Herb'];
 const get=lines=>reduce(dex,[...lines,'|upkeep','|turn|2'],0,A).records.p2.sneasler?.lost;
 assert.ok(get(prefix));
 for(const suffix of [['|switch|p2a: X|Milotic, L50|100/100','|switch|p2a: N|Sneasler, L50|100/100'],
  ['|-item|p2a: N|Choice Scarf'],['|-endability|p2a: N'],['|-ability|p2a: N|Poison Touch|[from] move: Skill Swap'],['|replace|p2a: N|Zoroark, L50|100/100']])
  assert.ok(!get([...prefix,...suffix]));
 assert.ok(!get([...prefix.slice(0,-1),'|switch|p2b: W|Weezing, L50|100/100','|-ability|p2b: W|Neutralizing Gas',prefix.at(-1)]));
 const v=reduce(dex,[...prefix.slice(0,-1),'|-ability|p2a: N|Unburden','|-ability|p2a: N|Levitate|[from] move: Skill Swap','|switch|p2a: X|Milotic, L50|100/100'],0,A);
 assert.equal(v.records.p2.sneasler.ability,'unburden');assert.equal(v.records.p2.sneasler.replaced,false);
});
test('verified forecast cannot erase public fields, item loss or slot ordering; incompatible identity fails closed',()=>{
 const b=battle(A,B);try{
  const {sample}=project(b,1,B);
  const req={joint:true,ledger:structuredClone(sample.ledger),scenarios:[structuredClone(sample.scenario)]};
  req.scenarios[0].opponent.reverse();req.ledger.pokemon.opponent.sneasler.item_active=true;req.ledger.pokemon.opponent.sneasler.status='par';delete req.ledger.pokemon.opponent.sneasler.volatiles.itemlost;
  const fixed=correctForecast(req,sample);assert.deepEqual(fixed.scenarios[0].opponent.map(m=>m.species),sample.scenario.opponent.map(m=>m.species));
  assert.equal(fixed.ledger.pokemon.opponent.sneasler.item_active,false);
  assert.ok(fixed.ledger.pokemon.opponent.sneasler.volatiles.itemlost);assert.equal(fixed.ledger.pokemon.opponent.sneasler.status,null);
  const invalid=structuredClone(req);invalid.scenarios[0].opponent.find(r=>r.species==='sneasler').ability='drought';assert.equal(correctForecast(invalid,sample),null);
  req.scenarios[0].opponent[0].species='unknown';assert.equal(correctForecast(req,sample),null);
 }finally{b.destroy();}
});

test('duplicate public identity rejects the sample; revealed old identity and suppressed ability cannot authorize uncertain refinement',()=>{
 const b=battle(A,B);try{
  const lines=publicLines(b),ambiguous=project(b,0,A,[...lines,'|switch|p2b: Disguise|Incineroar, L50|100/100']);
  assert.equal(ambiguous.sample,null);assert.match(ambiguous.unsupported,/ambiguous visible/);
  const suppressed=project(b,0,A,[...lines,'|-endability|p2a: Incineroar']);
  assert.ok(suppressed.sample);assert.match(suppressed.unsupported,/suppression/);
  const reveal=project(b,0,A,[...lines,'|replace|p2a: Reveal|Zoroark, L50|100/100']);
  assert.match(reveal.unsupported,/Illusion/);
  assert.ok(!reveal.sample.ledger.pokemon.opponent.incineroar);
  assert.equal(reveal.sample.ledger.pokemon.opponent.zoroark.active_turns,null);
  assert.equal(reveal.sample.ledger.pokemon.opponent.zoroark.entry_action_state,'unknown');
 }finally{b.destroy();}
});
