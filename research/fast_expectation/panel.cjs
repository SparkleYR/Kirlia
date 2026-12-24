'use strict';
const {owner,dex}=require('../../tools/strategy_eval.cjs');
const prior=require('../meta_only/observed-sets.json'),registrations=require('../meta_only/registration-teams.json').teams;
const family=name=>dex.toID(dex.species.get(name).baseSpecies),known=new Set(registrations.map(r=>r.sets.map(s=>s.family).sort().join('|')));
const priorExp=require('../public_expectation/panel.json');
const prev=[...priorExp.rosters.map(r=>r.six.split('|')),...require('../terminal_race/panel.json').rosters.map(r=>r.team.map(m=>family(m.species))),...require('../early_forks/panel.json').rosters.map(r=>r.six.split('|'))];
const rows=[
 ['fit','rain-snow-pivot',['Pelipper','Raichu','Archaludon','Froslass','Salamence','Kingambit']],
 ['fit','tailwind-pressure',['Whimsicott','Regidrago','Gholdengo','Sneasler','Rotom-Heat','Primarina']],
 ['fit','room-bulky-fire',['Farigiraf','Primarina','Camerupt','Rillaboom','Torkoal','Incineroar']],
 ['fit','screen-diverse-offense',['Grimmsnarl','Dragapult','Kingambit','Hydreigon','Milotic','Arcanine-Hisui']],
 ['fit','snow-rain-pivot',['Ninetales-Alola','Garchomp','Basculegion','Cobalion','Incineroar','Sinistcha']],
 ['fit','commander-tempo',['Dondozo','Tatsugiri','Whimsicott','Talonflame','Heatran','Maushold']]
];
function make(names,variant){
 const used=new Set(),refs=[],team=[];
 for(const [i,n] of names.entries()){
  const f=family(n),sets=prior.species[f]?.sets.map((r,index)=>({...r,index})).filter(r=>r.species===n&&!used.has(r.item));
  if(!sets?.length)throw Error('No compatible member '+n);
  const a=sets[0],alt=sets.find(x=>x.item!==a.item&&x.count>=2&&x.ability===a.ability)||sets.find(x=>x.moves.join('|')!==a.moves.join('|')&&x.count>=2&&x.ability===a.ability)||a;
  const s=variant&&i%2===0?alt:a;used.add(s.item);refs.push({family:f,index:s.index});
  const moves=s.moves.map(m=>dex.moves.get(m)),phys=moves.filter(m=>m.category==='Physical').length>moves.filter(m=>m.category==='Special').length;
  const slow=['torkoal','hatterene','rhyperior','drampa','dondozo','farigiraf'].includes(f),spe=slow?(variant?4:0):(variant?[12,32,17,24,23,8][i]:[32,18,25,7,6,29][i]);
  const evs={spe,[phys?'atk':'spa']:32,hp:Math.min(32,34-spe)};if(66-evs.hp-evs.spe-32>0)evs.spd=66-evs.hp-evs.spe-32;
  team.push({species:s.species,item:s.item,ability:s.ability,nature:s.nature||'Serious',moves:s.moves,evs:s.sp||evs,level:50});
 }
 const z=owner.team(team);if(!z.valid)throw Error('Native team invalid '+names.join('/'));
 return {refs,team};
}

function manifest(){
 const seen=[...prev],fresh=[45119,47297,50111],rosters=rows.map(([split,id,names],i)=>{
  const members=names.map(family),six=[...members].sort().join('|');
  if(known.has(six)||seen.some(x=>x.filter(f=>members.includes(f)).length>=5))throw Error('Group not disjoint '+id);seen.push(members);
  return {id,split,six,seat:i%2,firstTurn:1+i%3,order:i%3,prefixSeed:fresh[i%3],continuations:[3109,4621],variant:[make(names,0),make(names,1)]};
 });
 // Preserve previously declared but unconsumed calibration/assessment groups,
 // clocks, first-turn gate, both actual variants, seeds and bring orders.
 for(const [i,r] of priorExp.rosters.entries())if(r.split!=='fit')rosters.push({...r,order:i%3,prefixSeed:priorExp.seeds.prefix[i%3],continuations:priorExp.seeds.continuations});
 return {schema:'public-expected-terminal-fast-fit-v2',meaning:'6 new disjoint fit groups, untouched previous calibration/assessment definitions retained',rosters};
}
if(require.main===module)process.stdout.write(JSON.stringify(manifest(),null,2)+'\n');
module.exports={manifest};
