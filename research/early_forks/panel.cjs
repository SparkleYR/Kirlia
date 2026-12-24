'use strict';
const {owner,dex}=require('../../tools/strategy_eval.cjs'),crypto=require('node:crypto');
const prior=require('../meta_only/observed-sets.json'),reg=require('../meta_only/registration-teams.json').teams;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const group=(name)=>dex.toID(dex.species.get(name).baseSpecies);
const six=names=>names.map(group).sort().join('|');
const known=new Set(reg.map(r=>r.sets.map(s=>s.family).sort().join('|')));
const dev=require('../terminal_race/panel.json').rosters.map(r=>r.team.map(s=>group(s.species)));
const configs=[
 {id:'speed-tailwind',names:['Garchomp','Whimsicott','Gholdengo','Incineroar','Primarina','Tyranitar'],aStone:'Garchompite Z',bStone:'Choice Scarf'},
 {id:'snow-pressure',names:['Froslass','Milotic','Sneasler','Ninetales-Alola','Hydreigon','Arcanine-Hisui']},
 {id:'hard-room',names:['Farigiraf','Camerupt','Torkoal','Kingambit','Sinistcha','Rhyperior']},
 {id:'commander-rain',names:['Dondozo','Tatsugiri','Pelipper','Basculegion','Archaludon','Rillaboom']}
];
function make(config,variant){
 const used=new Set(),refs=[],team=[];
 for(const [i,name] of config.names.entries()){
  const family=group(name),all=prior.species[family].sets.map((r,index)=>({...r,index})).filter(r=>r.species===name&&!used.has(r.item));
  if(!all.length)throw Error('No compatible registered set '+name);
  const forced=i===0?(variant?config.bStone:config.aStone):null;
  const items=forced?all.filter(x=>x.item===forced):all;
  if(!items.length)throw Error('Missing requested archetype item '+forced);
  // Variant A most frequent linked set. B prioritizes a different linked
  // item of >=2 registrations or distinct move/nature, never fabricates them.
  const a=items[0],b=items.find(r=>r.count>=2&&r.item!==a.item&&r.ability===a.ability)||
   items.find(r=>r.count>=2&&r.moves.join('|')!==a.moves.join('|')&&r.ability===a.ability)||a;
  const r=variant&&!forced&&i%2===0?b:a;
  refs.push({family,index:r.index,count:r.count});
  used.add(r.item);
  const moves=r.moves.map(x=>dex.moves.get(x)),physical=moves.filter(m=>m.category==='Physical').length>moves.filter(m=>m.category==='Special').length;
  // Keep legal 66-point low/fast endpoints and appropriate role bulk without
  // calling them the actual registered hidden spreads.
  const slow=['torkoal','camerupt','rhyperior','dondozo','farigiraf'].includes(family),spe=slow?(variant?4:0):variant?[12,32,17,24,23,8][i]:[32,18,25,7,6,29][i];
  const evs={spe,[physical?'atk':'spa']:32,hp:Math.min(32,34-spe)};if(66-evs.hp-evs.spe-32>0)evs.spd=66-evs.hp-evs.spe-32;
  team.push({species:r.species,ability:r.ability,item:r.item,nature:r.nature||'Serious',moves:r.moves,evs:r.sp||evs,level:50});
 }
 const z=owner.team(team);if(!z.valid)throw Error('Native incompatible synthetic team '+config.id+' '+z.problems);
 return {refs,team};
}
function manifest(){
 return {schema:'early-public-fork-dev-1',purpose:'synthetic complete native actual continuation evaluation, source-linked sets and imputed SP',
  seeds:{prefix:[37061,41213],continuations:[53189,56003]},
  rosters:configs.map(c=>{
   const k=six(c.names),families=c.names.map(group);
   if(known.has(k)||dev.some(r=>r.filter(x=>families.includes(x)).length>=5))throw Error('Not species-six disjoint: '+c.id);
   return {id:c.id,six:k,variant:[make(c,0),make(c,1)]};
  })};
}
if(require.main===module)process.stdout.write(JSON.stringify(manifest(),null,2)+'\n');
module.exports={manifest};
