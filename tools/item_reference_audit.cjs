'use strict';
// Offline controlled reference comparison, not a new production damage engine.
const assert=require('node:assert/strict');
const calc=require('@smogon/calc');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {analyzeLive}=require('../src/python/kirlia/simulator/live-model.cjs');
const owner=new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');
const gen=calc.Generations.get(0);
const own={species:'charizard',ability:'Blaze',nature:'Timid',evs:{spa:32,spe:32,hp:2},
  moves:['dragonpulse','dragonclaw']};
const opponent={species:'arcanine',ability:'Flash Fire',nature:'Calm',evs:{hp:32,spd:32,def:2},
  moves:['heatwave','extremespeed']};
const control=[
 ['none',undefined,undefined,false],['specs','Choice Specs',undefined,false],
 ['vest',undefined,'Assault Vest',false],['both','Choice Specs','Assault Vest',false],
 ['magic-room','Choice Specs','Assault Vest',true]
];
// Analytical check specific to level-50 neutral, non-STAB, no critical,
// one-target special or physical move. No simulator callback is read by it.
// Champions base + 20 + SP, nature floored; stat multiplication rounds
// to nearest integer with halves down. See docs/MD_ITEM_REFERENCE_AUDIT.md.
const roundDownHalf=x=>Math.ceil(x-.5);
function formula(move,specs,vest,magic){
  let a=move==='dragonpulse'?109+20+32:Math.floor(.9*(84+20));
  let d=move==='dragonpulse'?Math.floor(1.1*(80+20+32)):80+20+2;
  if(!magic&&move==='dragonpulse'){if(specs)a=roundDownHalf(a*1.5);if(vest)d=roundDownHalf(d*1.5);}
  const power=move==='dragonpulse'?85:80;
  const damage=Math.floor(Math.floor(22*power*a/d)/50)+2;
  return [Math.floor(damage*.85),damage];
}
for(const [id,itemA,itemD,magic] of control){
  const a={...own,item:itemA}, b={...opponent,item:itemD};
  const ledger={turn:3,field:magic?{magicroom:{id:'magicroom',remaining:[3,3]}}:{}};
  const rows=analyzeLive(owner,{scenarios:[{own:[a],opponent:[b]}],ledger,joint:false}).scenarios[0].damage;
  const attacker=new calc.Pokemon(gen,'Charizard',{...a,level:50});
  const defender=new calc.Pokemon(gen,'Arcanine',{...b,level:50});
  for(const move of own.moves){
    const row=rows.find(d=>d.side===0&&d.actor==='charizard'&&d.target==='arcanine'&&d.move===move);
    assert.ok(row,'missing move '+move);
    const showdown=[row.min,row.max].map(x=>Math.round(x*defender.maxHP()));
    const calculator=calc.calculate(gen,attacker,defender,
        new calc.Move(gen,move==='dragonpulse'?'Dragon Pulse':'Dragon Claw'),
        new calc.Field({gameType:'Doubles',isMagicRoom:magic})).range();
    const analytical=formula(move,itemA,itemD,magic);
    console.log(JSON.stringify({id,move,showdown,calculator_0_12_0:calculator,analytical,
        agrees:JSON.stringify(showdown)===JSON.stringify(analytical)}));
    assert.deepEqual(showdown,analytical,'Controlled analytical envelope mismatch '+id+' '+move);
    const knownGap=move==='dragonpulse'&&['specs','vest'].includes(id);
    if(knownGap)assert.notDeepEqual(showdown,calculator,'Pinned calculator gap changed; re-audit');
    else assert.deepEqual(showdown,calculator,id+' '+move);
  }
}
