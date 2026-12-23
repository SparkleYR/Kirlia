'use strict';
// Independent restricted arithmetic vs pinned M-D overlay vs released
// Champions calculator. No model or planner, no cartridge claim.
const calc=require('@smogon/calc');
const {owner}=require('./strategy_eval.cjs');
const {analyzeLive}=require('../src/python/kirlia/simulator/live-model.cjs');
const gen=calc.Generations.get(0),mon=(species,ability,nature,evs,moves)=>({species,ability,nature,evs,moves});
// Explicit base data and move power independent of native stat calculation.
// All selected attacks are neutral single-target and non-STAB in these cases.
const cases=[
 {id:'heatran-milotic',own:mon('Heatran','Flash Fire','Timid',{spa:32,spe:32,hp:2},['Earth Power','Stone Edge']),opponent:mon('Milotic','Competitive','Calm',{hp:32,spd:32,def:2},['Scald','Recover']),
  a:{atk:90,spa:130},z:{hp:95,def:79,spd:125},nature:{atk:.9,spa:1,def:1,spd:1.1},power:[90,100]},
 {id:'gengar-arcanine',own:mon('Gengar','Cursed Body','Modest',{spa:32,spe:32,hp:2},['Psychic','Drain Punch']),opponent:mon('Arcanine','Flash Fire','Careful',{hp:32,spd:32,def:2},['Heat Wave','Extreme Speed']),
  a:{atk:65,spa:130},z:{hp:90,def:80,spd:80},nature:{atk:.9,spa:1.1,def:1,spd:1.1},power:[90,75]},
 {id:'raichu-arcanine',own:mon('Raichu','Lightning Rod','Adamant',{atk:32,spe:32,hp:2},['Focus Blast','Brick Break']),opponent:mon('Arcanine','Flash Fire','Bold',{hp:32,def:32,spd:2},['Heat Wave','Extreme Speed']),
  a:{atk:90,spa:90},z:{hp:90,def:80,spd:80},nature:{atk:1.1,spa:.9,def:1.1,spd:1},power:[120,75]},
 {id:'salamence-gengar',own:mon('Salamence','Intimidate','Timid',{spa:32,spe:32,hp:2},['Flamethrower','Stone Edge']),opponent:mon('Gengar','Cursed Body','Calm',{hp:32,spd:32,def:2},['Shadow Ball','Protect']),
  a:{atk:135,spa:110},z:{hp:60,def:60,spd:75},nature:{atk:.9,spa:1,def:1,spd:1.1},power:[90,100]},
];
const conditions=[['none',false,false,false,false,false],['specs',true,false,false,false,false],['vest',false,true,false,false,false],['both',true,true,false,false,false],
 ['magic-room',true,true,true,false,false],['attacker-item-lost',true,true,false,true,false],['defender-item-lost',true,true,false,false,true],['both-lost',true,true,false,true,true]];
const id=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
const roundHalfDown=x=>Math.ceil(x-.5),stat=(base,sp,nature)=>Math.floor((base+20+(sp||0))*nature);
function formula(c,k,cond){
 const [,specs,vest,magic,lostA,lostZ]=cond,special=k===0,sa=special?'spa':'atk',sd=special?'spd':'def';
 let a=stat(c.a[sa],c.own.evs[sa],c.nature[sa]),z=stat(c.z[sd],c.opponent.evs[sd],c.nature[sd]);
 if(special&&!magic){if(specs&&!lostA)a=roundHalfDown(a*1.5);if(vest&&!lostZ)z=roundHalfDown(z*1.5);}
 const base=Math.floor(Math.floor(22*c.power[k]*a/z)/50)+2;return [Math.floor(base*.85),base];
}
function audit(){
 const rows=[];
 for(const c of cases)for(const cond of conditions){
  const [name,specs,vest,magic,lostA,lostZ]=cond,own={...c.own,item:specs?'Choice Specs':''},opponent={...c.opponent,item:vest?'Assault Vest':''};
  const ledger={turn:3,field:magic?{magicroom:{id:'magicroom',remaining:[3,3]}}:{},pokemon:{own:{[id(own.species)]:{item_active:!lostA}},opponent:{[id(opponent.species)]:{item_active:!lostZ}}}};
  const scenario={own:[{...own,species:id(own.species),moves:own.moves.map(id)}],opponent:[{...opponent,species:id(opponent.species),moves:opponent.moves.map(id)}]};
  const native=analyzeLive(owner,{scenarios:[scenario],ledger,joint:false}).scenarios[0].damage;
  // The released Champions calculator is missing some newly legal M-D
  // species. Do not inject native stats to manufacture independent coverage.
  const available=!!gen.species.get(id(own.species))&&!!gen.species.get(id(opponent.species));
  const a=available?new calc.Pokemon(gen,own.species,{...own,item:lostA?'':own.item,level:50}):null,z=available?new calc.Pokemon(gen,opponent.species,{...opponent,item:lostZ?'':opponent.item,level:50}):null;
  for(const [k,move] of own.moves.entries()){
   const hit=native.find(r=>r.side===0&&r.actor===id(own.species)&&r.target===id(opponent.species)&&r.move===id(move));if(!hit)throw Error('Missing native envelope '+c.id+' '+move);
   const hp=c.z.hp+75+opponent.evs.hp,showdown=[hit.min,hit.max].map(x=>Math.round(x*hp)),analytical=formula(c,k,cond),calculator=available&&gen.moves.get(id(move))?calc.calculate(gen,a,z,new calc.Move(gen,move),new calc.Field({gameType:'Doubles',isMagicRoom:magic})).range():null;
   rows.push({case:c.id,condition:name,move,native:showdown,analytical,calculator,nativeMatchesAnalytical:JSON.stringify(showdown)===JSON.stringify(analytical),nativeMatchesReleasedCalc:calculator===null?null:JSON.stringify(showdown)===JSON.stringify(calculator)});
  }
 }
 return rows;
}
module.exports={audit,cases,conditions,formula};if(require.main===module)console.log(JSON.stringify(audit(),null,2));
