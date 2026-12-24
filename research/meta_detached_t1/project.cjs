'use strict';
// T1 detached own-view projection. It deliberately has no actual native
// Battle, Side, predicted future RNG, true foe sheet, or pending action.
const {normalize,reduce,buildSample}=require('../../tools/recovery_projection.cjs');
const {ownRequest,menu}=require('../meta_independent_next/raw-menu.cjs');
const {CANDIDATE}=require('../native_migration/runtime.cjs');
const id=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,''),ST=['hp','atk','def','spa','spd','spe'],BOOST=['atk','def','spa','spd','spe','accuracy','evasion'];
function fail(x){throw Error('Detached T1 unsupported: '+x);}
function previewPrefix(lines){
 if(!Array.isArray(lines)||lines.some(x=>typeof x!=='string'||/^\|(split|request|sideupdate|updatepoke|choice)\|/.test(x)))fail('nonpublic protocol');
 let started=false;return lines.filter(x=>{
  if(x==='|start')started=true;return (started||x.startsWith('|poke|'))&&x&&x!=='|'&&!x.startsWith('|t:|');
 });
}
// Exact native Champions level-50 points and PP formulas, copied from
// verified 7aa scripts.ts; compare supplied own stats/HP/active PP below.
const stat=(species,set,nature,k)=>{
 const n=species.baseStats[k]+(set.evs?.[k]||0)+(k==='hp'?75:20);
 return k==='hp'?n:Math.floor(n*(nature.plus===k?110:nature.minus===k?90:100)/100);
};
const pp=move=>move.noPPBoosts?move.pp:(move.pp/5+1)*4;
function project(owner,frame,revision){
 if(owner.runtime.revision!==CANDIDATE||owner.formatId!=='gen9championsvgc2026regmd')fail('native pin');
 if(!frame||Object.keys(frame).some(k=>!['seat','turn','publicPrefix','ownRequest','ownRegistration'].includes(k))||![0,1].includes(frame.seat)||frame.turn!==1||!Number.isInteger(revision))fail('detached initial view schema');
 const {seat,ownRegistration}=frame,lines=previewPrefix(frame.publicPrefix),req=ownRequest(frame.ownRequest,seat),dex=owner.sim.Dex.mod('champions'),ownID='p'+(seat+1);
 if(!Array.isArray(ownRegistration)||ownRegistration.length!==6||!req.active||req.forceSwitch||req.teamPreview||req.wait||req.side.pokemon.length!==4||req.active.length!==2)fail('initial move request required');
 if(lines.filter(l=>l==='|turn|1').length!==1||lines.some(l=>/^\|(move|cant|faint)\|/.test(l)||/^\|turn\|/.test(l)&&l!=='|turn|1'))fail('not pristine first move phase');
 const n=normalize(lines),view=reduce(dex,n.lines,seat,ownRegistration);
 if(n.issues.length||view.issues.length||view.turn!==1)fail('public state issues');
 const family=s=>id(dex.species.get(s).baseSpecies),roster=new Map(ownRegistration.map(m=>[family(m.species),m]));
 if(roster.size!==6||roster.has(''))fail('ambiguous own registration');
 const ownmons=req.side.pokemon.map((r,j)=>{
  const display=r.details.split(',')[0],s=roster.get(family(display));if(!s)fail('own species not registered');
  const registered=dex.species.get(s.species),species=dex.species.get(display);
  if(!registered.exists||!species.exists||family(species.id)!==family(registered.id))fail('own species/form');
  // The source own sheet knows canonical Greninja-Bond et al; initial public
  // display can show its family. No actual undisclosed opponent form used.
  const native=registered.id===species.id||id(registered.baseSpecies)===species.id?registered:species;
  if(native.isMega||native.id!==registered.id)fail('unexpected initial transformed own form');
  const set={nature:s.nature,evs:Object.fromEntries(ST.map(k=>[k,s.evs?.[k]??0]))},nature=dex.natures.get(set.nature);
  if(!nature.exists||Object.values(set.evs).some(x=>!Number.isInteger(x)||x<0||x>32)||Object.values(set.evs).reduce((a,b)=>a+b,0)>66)fail('own stat points/nature');
  const hm=/^(\d+)\/(\d+)(?: ([a-z]+))?$/.exec(r.condition||'');
  if(!hm||+hm[1]<=0||+hm[1]>+hm[2]||(+hm[2]!==stat(native,set,nature,'hp')&&native.baseStats.hp!==1))fail('own initial HP inconsistent');
  for(const k of ST.slice(1))if(r.stats?.[k]!==stat(native,set,nature,k))fail('own stat mismatch '+native.id+' '+k);
  const active=j<2;if(!!r.active!==active)fail('own selected active-slot order');
  const shown=active?n.raw[ownID+'ab'[j]]:null;
  if(active&&(!shown||family(shown.species)!==family(native.id)))fail('own public active slot disagrees');
  const observed=active?view.records[ownID][shown.species]:null;
  if(active&&(!observed||observed.fainted||observed.used||observed.last_move||observed.replaced||observed.suppressed||observed.volatiles?.gastroacid))fail('non-pristine or unverified own active');
  const moves=s.moves.map(id);
  if(JSON.stringify(moves)!==JSON.stringify(r.moves.map(id)))fail('own move set changed');
  const activeMoves=req.active[j]?.moves;
  if(active&&!r.commanding&&!activeMoves)fail('own active PP unavailable');
  if(activeMoves&&JSON.stringify(activeMoves.map(x=>id(x.id)))!==JSON.stringify(moves))fail('own active move order mismatch');
  const moveSlots=moves.map((m,k)=>{
   const move=dex.moves.get(m),max=pp(move),seen=activeMoves?.[k];if(!move.exists||!Number.isInteger(max)||max<=0)fail('invalid own native PP');
   if(seen&&(seen.pp!==max||seen.maxpp!==max))fail('spent/unknown active PP on first turn');
   // Before the first natural move, own unbrought/benched member has full PP
   // by native initial construction. No guessed PP beyond this T1 gate.
   return {id:move.id,pp:max,maxpp:max};
  });
  const volatiles={...(observed?.volatiles||{})},pair=view.pairs[ownID];
  if(r.commanding){if(!pair||pair.partner!==observed)fail('unproved Commander passenger');volatiles.commanding={};}
  if(pair?.host===observed)volatiles.commanded={};
  if(!r.item&&r.ability==='unburden'&&observed?.lost)volatiles.unburden={};
  if(observed?.volatileUnsupported)fail('unsupported volatile');
  return {species:native,set,item:r.item,ability:r.ability,moveSlots,hp:+hm[1],maxhp:+hm[2],fainted:false,isActive:active,status:hm[3]||'',boosts:Object.fromEntries(BOOST.map(k=>[k,observed?.boosts?.[k]||0])),activeMoveActions:0,volatiles,lastMove:undefined,ignoringAbility:()=>false};
 });
 // Own-side surrogate deliberately contains NO foe property or foe Side.
 const own={id:ownID,active:ownmons.slice(0,2),pokemon:ownmons,activeRequest:req,requestState:'move'};
 const facade={dex,sides:seat?[undefined,own]:[own,undefined]};
 const result=buildSample({b:facade,i:seat,ownTeam:ownRegistration,revision,lines});
 if(!result.sample||result.unsupported)fail(result.unsupported||'public reconstruction failed');
 return {...result,own,lines,legal:menu(req)};
}
module.exports={project,previewPrefix,stat,pp};
