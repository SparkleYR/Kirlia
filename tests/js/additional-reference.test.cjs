'use strict';
// Champions calculator and Showdown independently compute stats and damage.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const calc=require('@smogon/calc');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs');
const {analyzeLive}=require('../../src/python/kirlia/simulator/live-model.cjs');
const owner=new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');
const gen=calc.Generations.get(0);
const own=[
  {species:'garchomp',ability:'Rough Skin',nature:'Adamant',item:'Life Orb',evs:{atk:32,hp:16,spe:18},moves:['earthquake','dragonclaw']},
  {species:'charizard',ability:'Blaze',nature:'Timid',item:'Choice Specs',evs:{spa:32,spe:32,hp:2},moves:['heatwave','dragonpulse']},
];
const opponent=[
  {species:'rillaboom',ability:'Grassy Surge',nature:'Adamant',item:'Assault Vest',evs:{hp:32,atk:32,spd:2},moves:['woodhammer','grassyglide']},
  {species:'arcanine',ability:'Flash Fire',nature:'Calm',item:'Sitrus Berry',evs:{hp:32,spd:32,def:2},moves:['heatwave','extremespeed']},
];
const timed=id=>({id,remaining:[3,3]});
const cases=[
  ['held items',{}, {},{},{}],
  ['burn and boosts',{pokemon:{own:{garchomp:{status:'brn',boosts:{atk:2}},charizard:{boosts:{spa:1}}},opponent:{rillaboom:{boosts:{def:1}},arcanine:{boosts:{spd:1}}}}}, {},{},{}],
  ['grassy terrain',{field:{terrain:timed('grassyterrain')}},{terrain:'Grassy'},{},{}],
  ['reflect and light screen',{sides:{own:{reflect:timed('reflect')},opponent:{lightscreen:timed('lightscreen')}}},{},{isReflect:true},{isLightScreen:true}],
  ['magic room',{field:{magicroom:timed('magicroom')}},{isMagicRoom:true},{},{}],
  ['lost items and flash fire',{pokemon:{own:{charizard:{item_active:false}},opponent:{arcanine:{volatiles:{flashfire:{turn:2}}},rillaboom:{item_active:false}}}}, {},{},{}],
];
for(const [name,ledger,field,ownSide,oppSide] of cases) test('M-D reference: '+name,async t=>{
  const rows=analyzeLive(owner,{scenarios:[{own,opponent}],ledger:{turn:3,...ledger},joint:false}).scenarios[0].damage;
  assert.equal(rows.length,16);
  function setup(side,row) {
    const obs=ledger.pokemon?.[side]?.[row.species] || {};
    return new calc.Pokemon(gen,owner.sim.Dex.species.get(row.species).name,
      {...row,item:obs.item_active===false?undefined:row.item,boosts:obs.boosts,status:obs.status,abilityOn:Boolean(obs.volatiles?.flashfire),level:50});
  }
  for(const d of rows) {
    const a=d.side?'opponent':'own',b=d.side?'own':'opponent';
    const src=(d.side?opponent:own).find(m=>m.species===d.actor);
    const def=(d.side?own:opponent).find(m=>m.species===d.target);
    const attacker=setup(a,src),defender=setup(b,def);
    const attackerSide={...(d.side?oppSide:ownSide),isFireBoost:Boolean(ledger.pokemon?.[a]?.[src.species]?.volatiles?.flashfire)};
    const oracle=new calc.Field({gameType:'Doubles',...field,attackerSide,defenderSide:d.side?ownSide:oppSide});
    const move=new calc.Move(gen,owner.sim.Dex.moves.get(d.move).name);
    const expected=calc.calculate(gen,attacker,defender,move,oracle).range().map(x=>x/defender.maxHP());
    // The locked calculator release's Champions routines omit Choice Specs
    // and Assault Vest (compare calculateAtModsChampions and
    // calculateDfModsChampions). Retain these as visible TODO constraints
    // rather than copying Showdown's arithmetic into the oracle. Every other
    // cell must agree exactly. Magic Room and removal eliminate the issue.
    const itemGap = name!=='magic room' && name!=='lost items and flash fire' &&
      d.actor==='charizard' && ((d.move==='dragonpulse' && d.target==='arcanine') ||
      (d.move==='heatwave' && d.target==='rillaboom'));
    await t.test([d.actor,d.move,d.target].join(' '),{todo:itemGap?
      'Independent calculator 0.12.0 omits Champions Choice Specs / Assault Vest modifiers':false},
      ()=>assert.deepEqual([d.min,d.max],expected));
  }
});
