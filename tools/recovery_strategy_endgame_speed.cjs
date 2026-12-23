'use strict';
// Fixed known-assumption native counterfactuals, no item identification.
const {owner,sim}=require('./strategy_eval.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const mon=(species,ability,moves,nature,evs,item='')=>({species,ability,moves,nature,evs,item});
const fast={spe:32,spa:32,hp:2},physical={spe:32,atk:32,hp:2},bulk={hp:32,spa:32,spe:2};
const m=mon('salamence','intimidate',['dracometeor','protect'],'Timid',fast,'salamencite');
const p=mon('primarina','liquidvoice',['protect','moonblast'],'Modest',bulk);
const d=mon('regidrago','dragonsmaw',['dragonenergy','dragonpulse'],'Timid',fast),scarf={...d,item:'choicescarf'};
const f=mon('farigiraf','armortail',['helpinghand','protect'],'Quiet',bulk);
const g=mon('garchomp','roughskin',['dragonclaw','protect'],'Jolly',physical);
const h=mon('heatran','flashfire',['protect','earthpower'],'Modest',bulk);
const b=mon('basculegion','swiftswim',['wavecrash','protect'],'Adamant',physical);
const l=mon('pelipper','drizzle',['hurricane','protect'],'Modest',bulk);
const t=mon('torkoal','drought',['protect','heatwave'],'Quiet',bulk);
const r=mon('rillaboom','grassysurge',['grassyglide','protect'],'Adamant',physical);
const j=mon('indeedeef','psychicsurge',['protect','followme'],'Bold',bulk);
const o=mon('dondozo','unaware',['wavecrash','protect'],'Adamant',physical);
const q=mon('tatsugiri','commander',['protect','dracometeor'],'Timid',fast);
const e=(id,remaining)=>({id,remaining});
const drago=(id,attacker,foeState={},field={},sides={})=>({id,own:[m,p],opponent:[attacker,f],allowMega:{own:true,opponent:false},commands:['move 1 1 mega, move 1','move 1, move 1 -1'],foeState,field,sides});
const weather=(id,reserve,field)=>({id,own:[g,h],opponent:[b,p],bench:{opponent:[reserve]},field,commands:['move 1 1, move 1','move 1 1, switch 3']});
const grassy=(id,reserve)=>({id,own:[r,p],opponent:[d,h],bench:{opponent:[reserve]},field:{terrain:e('grassyterrain',[2,2])},commands:['move 1 1, move 1','move 2 1, switch 3']});
const commander=(id,active)=>({id,own:[{...h,moves:['earthpower','protect']},p],opponent:[o,active?q:{...q,ability:'stormdrain'}],foeState:active?{dondozo:{boosts:{atk:2,def:2,spa:2,spd:2,spe:2}}}:{},interaction:active?{host:'dondozo',partner:'tatsugiri'}:null,commands:['move 1 1, move 1',active?'move 1 1, pass':'move 1 1, move 1']});
const cases=[drago('mega-normal',d),drago('mega-scarf',scarf),drago('mega-scarf-paralysed',scarf,{regidrago:{status:'par'}}),drago('mega-scarf-lost',scarf,{regidrago:{item_active:false}}),
 drago('mega-scarf-room',scarf,{},{trickroom:e('trickroom',[1,1])}),drago('mega-scarf-wind-range',scarf,{},{},{own:{tailwind:e('tailwind',[0,1])}}),
 weather('rain-switch-on',l,{}),weather('rain-switch-sun',t,{weather:e('raindance',[3,3])}),weather('rain-switch-neutral',h,{}),
 grassy('grassy-kept',p),grassy('grassy-overwrite',j),commander('dozo-absent',false),commander('dozo-confirmed',true)];
function observe(c,seat,world=0){
 const flip=seat===2,i=seat-1,a=flip?'opponent':'own',z=flip?'own':'opponent';
 const scenario=flip?{own:c.opponent,opponent:c.own}:{own:c.own,opponent:c.opponent};
 scenario.bench=flip?{own:c.bench?.opponent||[],opponent:c.bench?.own||[]}:c.bench||{};
 scenario.allow_mega=flip?{own:!!c.allowMega?.opponent,opponent:!!c.allowMega?.own}:c.allowMega||{own:false,opponent:false};
 const ledger={turn:4,field:c.field||{},sides:{[a]:c.sides?.own||{},[z]:c.sides?.opponent||{}},pokemon:{[a]:{},[z]:c.foeState||{}},interactions:c.interaction?{[z]:c.interaction}:{}},
  root=createPosition(owner,scenario,ledger,world),commands=flip?[...c.commands].reverse():c.commands;
 const stat=(b,k)=>{const m=b.sides[k].active[0];return {species:m.species.id,item:m.item,ability:m.ability,speed:m.getActionSpeed(),hp:m.hp,maxhp:m.maxhp};};
 const order=b=>[stat(b,i),stat(b,1-i)];
 try{if(commands.some((c,k)=>!owner.legal(root,k).includes(c)))throw Error('Illegal fixed speed command '+c.id);
  const before=order(root);root.prng=new sim.PRNG([47,373,211,829]);const next=owner.advanceBattle(root,commands);
  try{const log=next.log.slice(root.log.length),moves=log.filter(x=>x.startsWith('|move|')).map(x=>x.split('|').slice(2,4));return {case:c.id,seat,world,before,after:order(next),moves,
   first:moves.find(x=>!['Protect','Helping Hand'].includes(x[1]))||null,weather:next.field.weather,terrain:next.field.terrain,
   effects:log.filter(x=>/^\|(?:-mega|-formechange|-fail|-immune|-activate|-weather|-fieldstart|-fieldend|faint)\|/.test(x))};}
  finally{next.destroy();}
 }finally{root.destroy();}
}
function trial(){return cases.flatMap(c=>[1,2].flatMap(seat=>(c.id.endsWith('wind-range')?[0,1]:[0]).map(world=>observe(c,seat,world))));}
module.exports={cases,observe,trial};if(require.main===module)console.log(JSON.stringify(trial(),null,2));
