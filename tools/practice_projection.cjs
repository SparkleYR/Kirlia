'use strict';
// ONLY for the simulated practice runner. Receives our registration and the
// spectator channel up to the present request. No opposing Side or RNG.
const id=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const terrains=new Set(['grassyterrain','electricterrain','mistyterrain','psychicterrain']);
const guards=new Set(['protect','detect','kingsshield','spikyshield','banefulbunker','silktrap','burningbulwark','endure']);
function project(lines,seat,ownTeam) {
 const own='p'+(seat+1),reg=new Map(ownTeam.map(r=>[id(r.species),r]));
 const slots={},records={},magic={active:false};let turn=0,terrain=null,last=null;
 const slotOf=s=>(/^(p[12][ab]):/.exec(s||'')||[])[1];
 const info=s=>slots[slotOf(s)];
 for(const line of lines){
  const [,k,who,what,extra,...tail]=line.split('|');
  if(k==='turn'){turn=Number(who);last=null;continue;}
  if(k==='upkeep'){if(terrain)terrain.ticks++;last=null;continue;}
  const pos=slotOf(who),side=pos?.slice(0,2);
  if(pos&&['switch','drag','replace','detailschange','-formechange'].includes(k)){
   const species=id(what.split(',')[0]),base=side+':'+species;
   let rec=records[base],prior=slots[pos];
   if(k==='switch'||k==='drag'){
    const known=side===own?reg.get(species):undefined;
    rec ||= {item:known?id(known.item):null,ability:known?id(known.ability):null,confirmedForm:false};
    rec.entry=turn;rec.usedSinceEntry=false;rec.guardTurn=null;rec.guardChain=0;rec.embargo=false;
    rec.lastMove=null;rec.moveTurn=null;
    // Switch-ins cannot carry a previously replaced/suppressed ability.
    rec.ability=known?id(known.ability):null;
   }else if(k==='replace'){
    // Illusion reveal: don't transfer a disguised registration's item.
    rec ||= {item:null,ability:null,entry:null,usedSinceEntry:null};
   }else{
    if(!prior)continue;
    rec=prior;rec.confirmedForm=true;
   }
   rec.species=species;rec.side=side;records[base]=rec;slots[pos]=rec;
   if(k==='switch'||k==='drag'||k==='replace')last=null;
  }
  const r=info(who);
  if(r&&k==='move'){
   r.usedSinceEntry=true;r.lastMove=id(what);r.moveTurn=turn;last={r,move:r.lastMove};
  }
  if(r&&k==='cant')r.usedSinceEntry=true;
  if(r&&k==='-item')r.item=id(what);
  if(r&&k==='-enditem')r.item='';
  if(r&&k==='-ability')r.ability=id(what);
  if(r&&(k==='-start'||k==='-end')){
   const v=id(what?.replace(/^move: /,''));if(v==='embargo')r.embargo=k==='-start';
   if(v==='gastroacid')r.ability=null; // don't ascribe an active Klutz
  }
  if(r&&k==='-singleturn'&&guards.has(id(what?.replace(/^move: /,'')))&&r.moveTurn===turn&&guards.has(r.lastMove)){
   if(r.guardTurn!==turn){r.guardChain=r.guardTurn===turn-1?r.guardChain+1:1;r.guardTurn=turn;}
  }
  if(k==='-fieldstart'||k==='-fieldend'){
   const name=id(who?.replace(/^move: /,''));
   if(name==='magicroom')magic.active=k==='-fieldstart';
   if(!terrains.has(name))continue;
   if(k==='-fieldend'){if(terrain?.id===name)terrain=null;continue;}
   const of=[what,extra,...tail].find(x=>x?.startsWith('[of] '));
   const setter=of?info(of.slice(5)):last?.move===name?last.r:null;
   let duration=[5,8],evidence='unknown setter/item';
   if(setter && (magic.active||setter.embargo||setter.item!==null&&setter.item!==undefined&&setter.item!=='terrainextender')){
    duration=[5,5];evidence='known inactive or non-extending item at activation';
   }else if(setter?.item==='terrainextender'&&setter.ability&&!['klutz','neutralizinggas'].includes(setter.ability)){
    duration=[8,8];evidence='known active Terrain Extender at activation';
   }
   terrain={id:name,ticks:0,duration,evidence};
  }
 }
 let observed=null;
 if(terrain){
  const [lo,hi]=terrain.duration;
  const remain=[lo,hi].map(n=>n-terrain.ticks).filter(n=>n>0);
  if(!remain.length)throw Error('Public timer inconsistent with complete simulator log; do not fabricate an extra turn');
  observed={id:terrain.id,remaining:[Math.min(...remain),Math.max(...remain)],evidence:terrain.evidence};
 }
 return {terrain:observed,slots,turn};
}
function effective(sample,lines,seat){
 const facts=project(lines,seat,sample.own_team);
 if(facts.turn!==sample.ledger.turn)throw Error('Practice projection and decision turn differ');
 const ledger=structuredClone(sample.ledger);
 if(facts.terrain)ledger.field.terrain={...ledger.field.terrain,...facts.terrain};
 else delete ledger.field.terrain;
 for(const [pos,r] of Object.entries(facts.slots)){
  const side=pos.startsWith('p'+(seat+1))?'own':'opponent';
  const rec=ledger.pokemon[side][r.species];if(!rec||rec.fainted)continue;
  if(r.entry!=null&&!r.usedSinceEntry&&r.entry>=facts.turn-1)rec.active_turns=0;
  if(r.guardTurn===facts.turn-1&&r.guardChain>0){
   rec.protected_turn=r.guardTurn;rec.protect_chain=r.guardChain;
  }
 }
 return {...sample,ledger};
}
module.exports={project,effective};
