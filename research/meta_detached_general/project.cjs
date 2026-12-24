'use strict';
const T1=require('../meta_detached_t1/project.cjs'),H=require('./own-history.cjs'),{normalize,reduce,buildSample}=require('../../tools/recovery_projection.cjs'),F=require('../md_rule_audit/flashfire_adapter.cjs'),{menu}=require('../meta_independent_next/raw-menu.cjs'),{CANDIDATE}=require('../native_migration/runtime.cjs');
const id=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,''),ST=['hp','atk','def','spa','spd','spe'],BOOST=['atk','def','spa','spd','spe','accuracy','evasion'];
function fail(x){throw Error('Detached general unsupported: '+x);}
function megaCompatible(dex,registered,current,item,observed){
 if(current.id===registered.id)return true;
 if(!current.isMega||id(current.baseSpecies)!==id(registered.baseSpecies)||id(observed?.species)!==current.id)return false;
 const forms=dex.items.get(item).megaStone;return typeof forms==='string'?id(forms)===current.id:forms&&Object.values(forms).map(id).includes(current.id);
}
function project(owner,frame,revision){
 if(frame?.turn===1){const q={...frame};delete q.history;return T1.project(owner,q,revision);}
 if(owner.runtime.revision!==CANDIDATE||owner.formatId!=='gen9championsvgc2026regmd')fail('native pin');
 const {seat,ownRegistration}=frame,history=H.reconstruct(owner,frame,revision),{dex,request:req,lines}=history,ownID='p'+(seat+1),family=s=>id(dex.species.get(s).baseSpecies);
 if(req.wait||req.teamPreview||req.forceSwitch||!req.active||req.active.length!==2||req.side.pokemon.length!==4)fail('ordinary own move request');
 const n=normalize(lines),view=reduce(dex,n.lines,seat,ownRegistration),fn=F.normalize(lines),fv=F.reduce(dex,fn.lines,seat,ownRegistration);
 if(n.issues.length||view.issues.length||fn.issues.length||fv.issues.length||view.turn!==frame.turn)fail('public ledger issue');
 const ownmons=req.side.pokemon.map((r,j)=>{
  const display=r.details.split(',')[0],fam=family(display),hist=history.by.get(fam),s=hist?.source;if(!s)fail('own member outside immutable history');
  const registered=dex.species.get(s.species),species=dex.species.get(display),native=registered.id===species.id||id(registered.baseSpecies)===species.id?registered:species;
  if(!registered.exists||!species.exists||family(species.id)!==family(registered.id))fail('own species/form');
  const fainted=r.condition==='0 fnt',slot=j<2,active=slot&&!fainted,shown=slot?n.raw[ownID+'ab'[j]]:null,observed=Object.values(view.records[ownID]).find(x=>family(x.species)===fam);
  if(!!r.active!==slot||hist.active!==active||slot&&history.slots[j]!==fam||active&&(!shown||family(shown.species)!==fam))fail('own active slot identity mismatch');
  if(active&&(!observed||observed.fainted||observed.replaced||observed.suppressed||observed.volatiles?.gastroacid))fail('own public active unresolved');
  if(fainted&&(!hist.fainted||!observed?.fainted))fail('own faint not publicly established');
  if(!megaCompatible(dex,registered,native,r.item,observed))fail('unproved form transition');
  const set={nature:s.nature,evs:Object.fromEntries(ST.map(k=>[k,s.evs?.[k]??0]))},nature=dex.natures.get(set.nature),max=T1.stat(native,set,nature,'hp');
  const hm=fainted?['',0,max,hist.departed?'':observed?.status||'']:/^(\d+)\/(\d+)(?: ([a-z]+))?$/.exec(r.condition||'');
  if(!hm||!fainted&&+hm[1]<=0||+hm[1]>+hm[2]||(+hm[2]!==max&&native.baseStats.hp!==1))fail('own exact HP/stat inconsistency');
  for(const k of ST.slice(1))if(r.stats?.[k]!==T1.stat(native,set,nature,k))fail('own current stat inconsistent');
  const moves=s.moves.map(id);if(JSON.stringify(moves)!==JSON.stringify(r.moves.map(id)))fail('own move slot changed');
  const currentMoves=req.active[j]?.moves;
  if(active&&!r.commanding&&!currentMoves)fail('current active PP unavailable');
  if(active&&currentMoves&&(currentMoves.length!==moves.length||currentMoves.some(m=>m.pp==null||m.maxpp==null)||JSON.stringify(currentMoves.map(x=>id(x.id)))!==JSON.stringify(moves)))fail('pruned/locked/called move request not yet qualified');
  if(hist.actionsUnknown)fail('own natural action count unresolved from visible history');
  const moveSlots=fainted?[]:moves.map(m=>{const maxpp=T1.pp(dex.moves.get(m)),pp=hist.pp[m];if(!Number.isInteger(pp)||pp<0||pp>maxpp)fail('own move PP still unknown: '+native.id+' '+m+' ('+(hist.ppUnknownReason[m]||'not observed')+')');return {id:m,pp,maxpp};});
  const volatiles=active?{...(observed?.volatiles||{})}:{},pair=view.pairs[ownID];
  if(r.commanding){if(!pair||pair.partner!==observed)fail('unproved Commander passenger');volatiles.commanding={};}
  if(active&&pair?.host===observed)volatiles.commanded={};
  if(active&&!r.item&&r.ability==='unburden'&&observed?.lost)volatiles.unburden={};
  if(active&&observed?.guardTurn===frame.turn-1&&observed.guardChain)volatiles.stall={};
  if(active&&hist.last&&['choiceband','choicespecs','choicescarf'].includes(r.item)){
   if(hist.itemAtLast===r.item&&!hist.itemChanged)volatiles.choicelock={};
   else if(hist.itemChanged)fail('choice-item acquisition history unresolved');
  }
  const ff=fv.records[ownID]?.[native.id]?.volatiles?.flashfire;if(active&&ff){delete volatiles.abilityflashfire;volatiles.flashfire={};}
  if(volatiles.encore){const lock=observed.volatiles.encore,rem=lock.remaining;if(!Array.isArray(rem)||rem.length!==2||rem[0]!==rem[1]||rem[0]<=0||!lock.move)fail('exact Encore duration not established');volatiles.encore={move:lock.move,duration:rem[0]};}
  return {species:native,set,item:r.item,ability:r.ability,moveSlots,hp:+hm[1],maxhp:+hm[2],fainted,isActive:active,status:hm[3]||'',boosts:Object.fromEntries(BOOST.map(k=>[k,active?(observed?.boosts?.[k]||0):0])),activeMoveActions:hist.actions,volatiles,lastMove:hist.last?{id:hist.last}:undefined,ignoringAbility:()=>false};
 });
 const own={id:ownID,active:ownmons.slice(0,2),pokemon:ownmons,activeRequest:req,requestState:'move'},facade={dex,sides:seat?[undefined,own]:[own,undefined]};
 const result=buildSample({b:facade,i:seat,ownTeam:ownRegistration,revision,lines});
 if(!result.sample||result.unsupported)fail(result.unsupported||'public reconstruction failed');return {...result,own,lines,legal:menu(req),historyTelemetry:{ppInferred:history.ppInferred,ppRefreshed:history.ppRefreshed,ppMarkedUnknown:history.ppMarkedUnknown}};
}
module.exports={project};
