'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {owner,sim,step}=require('../../tools/strategy_eval.cjs');
const {publicLines}=require('../../tools/offline_arena.cjs');
const {buildSample,correctForecast}=require('../../tools/recovery_projection.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const make=(species,ability,moves)=>({species,ability,moves,item:'',nature:'Serious',evs:{hp:32,def:32,spe:2},level:50});
const K=[make('Gallade','Sharpness',['Quick Guard','Wide Guard','Protect','Swords Dance']),
 make('Primarina','Liquid Voice',['Calm Mind','Protect']),make('Heatran','Flash Fire',['Iron Defense']),
 make('Milotic','Competitive',['Coil']),make('Garchomp','Rough Skin',['Swords Dance']),make('Rillaboom','Grassy Surge',['Swords Dance'])];
const F=[make('Garchomp','Rough Skin',['Swords Dance']),make('Milotic','Competitive',['Coil']),
 make('Gardevoir','Synchronize',['Calm Mind']),make('Heatran','Flash Fire',['Iron Defense']),K[0],K[1]];
const battle=()=>{const b=new sim.Battle({formatid:owner.format().id,seed:[1,2,3,4],send(){},p1:{name:'A',team:structuredClone(K)},p2:{name:'B',team:structuredClone(F)}});step(b,['team 1234','team 1234']);return b;};
const go=(b,cmd)=>step(b,[cmd+', move 1','move 1, move 1']);
function check(b,chain){
 const native=b.p1.pokemon.find(m=>m.species.id==='gallade');
 assert.equal(native.volatiles.stall?.counter??1,3**chain);
 const lines=publicLines(b);
 for(const [i,team] of [K,F].entries()){
  const sides=[];sides[i]=b.sides[i];Object.defineProperty(sides,1-i,{get(){throw Error('unowned native side');}});
  const {sample}=buildSample({b:{dex:b.dex,sides},i,ownTeam:team,revision:b.turn,lines});
  const side=i?'opponent':'own';
  const actual=sample.ledger.pokemon[side].gallade;assert.ok(actual);
  assert.equal(actual.protect_chain??0,chain);
  assert.equal(actual.protected_turn,chain?b.turn-1:undefined);
  const w=createPosition(owner,sample.scenario,sample.ledger);
  try{const m=w.sides[i].pokemon.find(m=>m.species.id==='gallade');
   assert.equal(m.volatiles.stall?.counter??1,3**chain);assert.equal(m.volatiles.stall?.duration??0,chain?1:0);
   // Protect stays legal at every nonzero count. Repeated failure is a
   // probability, not a move ban. Hidden enemy movesets are not assumed.
   if(!i&&native.isActive)assert.ok(owner.legal(w,0).some(cmd=>cmd.startsWith('move 3,')));
  }finally{w.destroy();}
  const request={joint:true,ledger:structuredClone(sample.ledger),scenarios:[structuredClone(sample.scenario)]};
  Object.assign(request.ledger.pokemon[side].gallade,{protected_turn:b.turn-1,protect_chain:6});
  const fixed=correctForecast(request,sample);assert.ok(fixed);
  assert.equal(fixed.ledger.pokemon[side].gallade.protect_chain??0,chain);
 }
}
test('both public seats hydrate actual personal and team guard, and native failure resets the next chance',()=>{
 const b=battle();try{
  go(b,'move 1');check(b,1);go(b,'move 2');check(b,2);
  // Wide and Quick Guard had no personal success roll; following Protect
  // must now roll exactly 1/9. Force and inspect only the native StallMove
  // draw, leaving tie-breaks and battle mechanics untouched.
  const random=b.randomChance.bind(b);const draws=[];let fail=false;
  b.randomChance=(n,d)=>{if(n===1&&[3,9,27].includes(d)){draws.push(d);return !fail;}return random(n,d);};
  go(b,'move 3');assert.deepEqual(draws,[9]);check(b,3);
  fail=true;go(b,'move 3');assert.deepEqual(draws,[9,27]);check(b,0);
  assert.ok(publicLines(b).some(s=>s.startsWith('|-fail|p1a: Gallade')));
  go(b,'move 3');assert.deepEqual(draws,[9,27]);check(b,1);
  go(b,'move 4');check(b,0);
 }finally{b.destroy();}
});
test('switch out and re-entry do not restore stall from the previous entry',()=>{
 const b=battle();try{go(b,'move 3');check(b,1);go(b,'switch 3');check(b,0);
  go(b,'switch 3');check(b,0);go(b,'move 3');check(b,1);
 }finally{b.destroy();}
});
test('called Detect can prove Protect success without adding Detect to opponent moveslots; Mat Block does not',()=>{
 const {reduce}=require('../../tools/recovery_projection.cjs');
 const prefix=['|switch|p1a: Ally|Heatran, L50|100/100','|switch|p2a: Opp|Gallade, L50|100/100','|turn|1',
  '|move|p2a: Opp|Sleep Talk|p2a: Opp','|move|p2a: Opp|Detect|p2a: Opp|[from] move: Sleep Talk'];
 const view=s=>reduce(sim.Dex.mod('champions'),[...prefix,...s,'|upkeep','|turn|2'],0,K).records.p2.gallade;
 const ok=view(['|-singleturn|p2a: Opp|Protect']);assert.equal(ok.guardChain,1);assert.deepEqual(ok.moves,['sleeptalk']);
 assert.equal(view(['|-fail|p2a: Opp']).guardChain,0);
 assert.equal(view(['|-singleturn|p2a: Opp|Wide Guard']).guardChain,0);
 assert.equal(view(['|move|p2a: Opp|Mat Block|p2a: Opp','|-singleturn|p2a: Opp|Mat Block']).guardChain,0);
});
