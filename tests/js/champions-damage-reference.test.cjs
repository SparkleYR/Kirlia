'use strict';
// Independent formula implementation. Generation 0 in @smogon/calc is
// Champions (Stat Points), not the Scarlet/Violet generation-nine rules.
const test=require('node:test');
const assert=require('node:assert/strict');
const calc=require('@smogon/calc');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs');
const {analyzeLive}=require('../../src/python/kirlia/simulator/live-model.cjs');
const owner=new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');
const gen=calc.Generations.get(0);
const mon=(species,ability,nature,evs,moves)=>({species,ability,nature,evs,moves});
const own=[
  mon('charizard','Blaze','Modest',{spa:32,hp:20,spe:14},['heatwave','dragonpulse']),
  mon('garchomp','Rough Skin','Jolly',{atk:32,spe:32,hp:2},['dragonclaw','earthquake'])
];
const opponent=[
  mon('rillaboom','Grassy Surge','Adamant',{hp:32,atk:32,spd:2},['woodhammer','highhorsepower']),
  mon('arcanine','Flash Fire','Calm',{spd:30,hp:30,def:6},['heatwave','extremespeed'])
];
for (const [name,id,weather] of [['clear',null,undefined],['sun','sunnyday','Sun'],['rain','raindance','Rain']]) {
  test('M-D damage envelope vs independent Champions calculator: '+name,()=>{
    const board={own,opponent};
    const field=id?{weather:{id,remaining:[3,3]}}:{};
    const oracleField=new calc.Field({gameType:'Doubles',weather});
    const rows=analyzeLive(owner,{scenarios:[board],ledger:{turn:3,field},joint:false}).scenarios[0].damage;
    assert.equal(rows.length,16);
    for(const d of rows) {
      const side=d.side ? opponent:own, other=d.side?own:opponent;
      const a=side.find(m=>m.species===d.actor), b=other.find(m=>m.species===d.target);
      // Use only display labels from the runtime, never its stats or damage.
      const nameOf=id=>owner.sim.Dex.species.get(id).name;
      const attacker=new calc.Pokemon(gen,nameOf(a.species),{...a,level:50});
      const defender=new calc.Pokemon(gen,nameOf(b.species),{...b,level:50});
      const move=new calc.Move(gen,owner.sim.Dex.moves.get(d.move).name);
      const expected=calc.calculate(gen,attacker,defender,move,oracleField).range();
      assert.deepEqual([d.min,d.max],expected.map(h=>h/defender.maxHP()),JSON.stringify([name,d.actor,d.move,d.target,expected]));
    }
  });
}
