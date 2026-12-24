'use strict';
const {owner,dex}=require('../../tools/strategy_eval.cjs');
const prior=require('../meta_only/observed-sets.json'),registrations=require('../meta_only/registration-teams.json').teams;
const family=name=>dex.toID(dex.species.get(name).baseSpecies),known=new Set(registrations.map(r=>r.sets.map(s=>s.family).sort().join('|')));
const prev=[...require('../terminal_race/panel.json').rosters.map(r=>r.team.map(m=>family(m.species))),...require('../early_forks/panel.json').rosters.map(r=>r.six.split('|'))];
const rows=[
 ['fit','rain-pivot',['Pelipper','Archaludon','Basculegion','Raichu','Scizor','Primarina']],
 ['fit','sun-control',['Charizard','Venusaur','Torkoal','Incineroar','Farigiraf','Dragonite']],
 ['fit','sand-pressure',['Tyranitar','Excadrill','Rillaboom','Dragapult','Gholdengo','Milotic']],
 ['fit','screen-setup',['Grimmsnarl','Gholdengo','Dragonite','Volcarona','Rillaboom','Sneasler']],
 ['calibration','rain-alt',['Politoed','Basculegion','Archaludon','Incineroar','Salamence','Raichu']],
 ['calibration','psychic-redirection',['Indeedee-F','Armarouge','Kingambit','Sylveon','Cobalion','Whimsicott']],
 ['calibration','snow-bulk',['Ninetales-Alola','Froslass','Glaceon','Heatran','Garchomp','Sinistcha']],
 ['calibration','room-redirection',['Hatterene','Indeedee-F','Torkoal','Rhyperior','Drampa','Kingambit']],
 ['assessment','sun-tailwind',['Charizard','Whimsicott','Garchomp','Regidrago','Heatran','Milotic']],
 ['assessment','commander-balance',['Dondozo','Tatsugiri','Floette-Eternal','Sneasler','Kingambit','Rotom-Heat']],
 ['assessment','redirection-setup',['Maushold','Annihilape','Volcarona','Primarina','Garchomp','Farigiraf']],
 ['assessment','fast-bulky-pivot',['Dragapult','Incineroar','Salamence','Cobalion','Raichu','Heatran']]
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
 const seen=[...prev],rosters=rows.map(([split,id,names],i)=>{
  const members=names.map(family),six=[...members].sort().join('|');
  if(known.has(six)||seen.some(x=>x.filter(f=>members.includes(f)).length>=5))throw Error('Group not disjoint '+id);seen.push(members);
  return {id,split,six,seat:i%2,firstTurn:1+i%3,variant:[make(names,0),make(names,1)]};
 });
 return {schema:'public-expected-terminal-dev-v1',meaning:'synthetic 12 group fit/calibration/assessment, all group assignments fixed before outcomes',seeds:{prefix:[60103,62003,64301],continuations:[27011,28507]},rosters};
}
if(require.main===module)process.stdout.write(JSON.stringify(manifest(),null,2)+'\n');
module.exports={manifest};
