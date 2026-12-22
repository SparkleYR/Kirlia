'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {project,effective}=require('../../tools/practice_projection.cjs');
const {owner,sim,step}=require('../../tools/strategy_eval.cjs');
const {extractChannelMessages}=require('../../out/engine/md/upstream/dist/sim/battle.js');
const row=(species,item='',ability='No Ability')=>({species,item,ability,nature:'Serious',
 evs:{hp:32,spe:32,def:2},moves:['protect'],level:50});
const team=item=>[row('Rillaboom',item,'Grassy Surge'),row('Milotic'),row('Sylveon'),row('Raichu')];
const other=[row('Garchomp'),row('Incineroar'),row('Espeon'),row('Talonflame')];
const lines=(seat='p1')=>['|switch|'+seat+'a: Grass|Rillaboom, L50|100/100','|-fieldstart|move: Grassy Terrain|[from] ability: Grassy Surge|[of] '+seat+'a: Grass','|turn|1'];
test('actual native terrain through every request: ordinary and extender, both seats; no hidden foe item',()=>{
 for(const seat of [0,1])for(const item of ['Assault Vest','Terrain Extender']){
  const own=team(item),sides=seat?[other,own]:[own,other];
  const b=new sim.Battle({formatid:owner.format().id,seed:[1,2,3,4],send(){},
   p1:{name:'A',team:structuredClone(sides[0])},p2:{name:'B',team:structuredClone(sides[1])}});
  try{
   step(b,['team 1234','team 1234']);
   const duration=item==='Assault Vest'?5:8;
   for(let turn=1;turn<=duration+1;turn++){
    const log=extractChannelMessages(b.log.join('\n'),[0])[0],p=project(log,seat,own);
    assert.deepEqual(p.terrain?.remaining??null,turn>duration?null:[duration+1-turn,duration+1-turn]);
    assert.equal(p.terrain?.remaining[0]??0,b.field.terrainState.duration??0);
    if(turn===1)assert.deepEqual(project(log,1-seat,other).terrain.remaining,[5,8]);
    if(turn<=duration)step(b,['move 1, move 1','move 1, move 1']);
   }
  }finally{b.destroy();}
 }
});
test('item state is frozen at activation; unknown source, removed item and Magic Room remain distinct',()=>{
 const base=lines(),own=team('Terrain Extender');
 assert.deepEqual(project([...base,'|-enditem|p1a: Grass|Terrain Extender'],0,own).terrain.remaining,[8,8]);
 assert.deepEqual(project([base[0],'|-enditem|p1a: Grass|Terrain Extender',...base.slice(1)],0,own).terrain.remaining,[5,5]);
 assert.deepEqual(project([base[0],'|-fieldstart|move: Magic Room',...base.slice(1)],0,own).terrain.remaining,[5,5]);
 assert.deepEqual(project(['|-fieldstart|move: Grassy Terrain','|turn|1'],0,own).terrain.remaining,[5,8]);
 assert.deepEqual(project([...base,'|-fieldend|move: Grassy Terrain'],0,own).terrain,null);
});
test('midturn mirror switch + observed guard reach planner input, but a different actor does not inherit facts',()=>{
 const sample={own_team:team('Assault Vest'),ledger:{turn:2,field:{},pokemon:{own:{milotic:{},raichu:{}},opponent:{raichu:{active_turns:1}}}}};
 const log=['|switch|p1a: Aqua|Milotic, L50|100/100','|switch|p1b: A|Raichu, L50|100/100','|switch|p2a: Old|Espeon, L50|100/100',
 '|turn|1','|switch|p2a: New|Raichu, L50|100/100','|move|p1a: Aqua|Protect|p1a: Aqua','|-singleturn|p1a: Aqua|Protect','|upkeep','|turn|2'];
 const out=effective(sample,log,0);
 assert.equal(out.ledger.pokemon.opponent.raichu.active_turns,0);
 assert.equal(out.ledger.pokemon.own.milotic.protect_chain,1);
 assert.equal(out.ledger.pokemon.own.raichu.protect_chain,undefined);
 assert.equal(sample.ledger.pokemon.opponent.raichu.active_turns,1);
 const denied=effective(sample,log.filter(x=>!x.startsWith('|-singleturn')),0);
 assert.equal(denied.ledger.pokemon.own.milotic.protect_chain,undefined);
});
