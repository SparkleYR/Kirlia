'use strict';
// Prospective bounded T2 public own-history adapter. Keeps T1 qualified code
// immutable. Do not infer private counters, exact switched-out PP, unknown
// current form, or hidden unavailable causes.
const T1=require('../meta_detached_t1/project.cjs'),{normalize,reduce,buildSample}=require('../../tools/recovery_projection.cjs'),F=require('../md_rule_audit/flashfire_adapter.cjs'),{ownRequest,menu}=require('../meta_independent_next/raw-menu.cjs'),{CANDIDATE}=require('../native_migration/runtime.cjs');
const id=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,''),ST=['hp','atk','def','spa','spd','spe'],BOOST=['atk','def','spa','spd','spe','accuracy','evasion'];
function fail(x){throw Error('Detached T2 unsupported: '+x);}
function megaCompatible(dex,registered,current,item,observed){
 if(current.id===registered.id)return true;
 if(!current.isMega||id(current.baseSpecies)!==id(registered.baseSpecies)||id(observed?.species)!==current.id)return false;
 const stone=dex.items.get(item),forms=stone.megaStone;
 if(typeof forms==='string')return id(forms)===current.id;
 return forms&&Object.values(forms).map(id).includes(current.id);
}
function project(owner,frame,revision){
 if(frame?.turn===1){const q={...frame};delete q.history;return T1.project(owner,q,revision);}
 if(owner.runtime.revision!==CANDIDATE||owner.formatId!=='gen9championsvgc2026regmd')fail('native pin');
 if(!frame||Object.keys(frame).some(k=>!['seat','turn','publicPrefix','ownRequest','ownRegistration','history'].includes(k))||![0,1].includes(frame.seat)||frame.turn!==2||!Number.isInteger(revision))fail('initial T2 own-history schema');
 const {seat,ownRegistration}=frame,lines=T1.previewPrefix(frame.publicPrefix),req=ownRequest(frame.ownRequest,seat),dex=owner.sim.Dex.mod('champions'),ownID='p'+(seat+1);
 if(!Array.isArray(frame.history)||frame.history.length!==1||!frame.history[0]||Object.keys(frame.history[0]).some(k=>!['turn','publicPrefix','ownRequest','acceptedCommand'].includes(k))||frame.history[0].turn!==1)fail('one immutable prior T1 own request/command required');
 const h=frame.history[0],prior=T1.previewPrefix(h.publicPrefix),old=ownRequest(h.ownRequest,seat);
 if(prior.length>=lines.length||JSON.stringify(lines.slice(0,prior.length))!==JSON.stringify(prior))fail('prior spectator observation is not exact prefix');
 if(!menu(old).includes(h.acceptedCommand))fail('prior accepted own command outside visible offer');
 if(!req.active||req.forceSwitch||req.wait||req.teamPreview||req.side.pokemon.length!==4||req.active.length!==2||old.side.pokemon.length!==4||!old.active)fail('ordinary four-member own move request required');
 const suffix=lines.slice(prior.length);
 if(lines.filter(l=>l==='|turn|1').length!==1||suffix.filter(l=>l==='|turn|2').length!==1||suffix.some(l=>/^\|turn\|/.test(l)&&l!=='|turn|2'))fail('not first subsequent turn');
 if(h.acceptedCommand.split(', ').some(x=>!/^move |^pass$/.test(x)))fail('own switch/PP history not yet qualified');
 // First bounded milestone: no own departure/faint/revival or slot change.
 // Opposing replacement/faint may occur provided public projection supports it.
 if(suffix.some(l=>new RegExp('^\\|(?:switch|drag|faint|replace|swap)\\|'+ownID).test(l)))fail('own departure/faint/reslot PP history not yet qualified');
 const n=normalize(lines),view=reduce(dex,n.lines,seat,ownRegistration),fn=F.normalize(lines),fv=F.reduce(dex,fn.lines,seat,ownRegistration);
 if(n.issues.length||view.issues.length||fn.issues.length||fv.issues.length||view.turn!==2)fail('public state issues');
 const family=s=>id(dex.species.get(s).baseSpecies),roster=new Map(ownRegistration.map(m=>[family(m.species),m]));
 if(roster.size!==6||roster.has(''))fail('ambiguous own registration');
 // Prove the first observation was itself a qualified pristine T1 frame.
 T1.project(owner,{seat,turn:1,publicPrefix:prior,ownRequest:old,ownRegistration},revision);
 const ownmons=req.side.pokemon.map((r,j)=>{
  const display=r.details.split(',')[0],s=roster.get(family(display)),earlier=old.side.pokemon[j],oldDisplay=earlier.details.split(',')[0];
  if(!s||family(oldDisplay)!==family(display))fail('own selected order/family changed');
  const registered=dex.species.get(s.species),species=dex.species.get(display);
  if(!registered.exists||!species.exists||family(species.id)!==family(registered.id))fail('own species/form');
  const native=registered.id===species.id||id(registered.baseSpecies)===species.id?registered:species;
  const active=j<2,shown=active?n.raw[ownID+'ab'[j]]:null,observed=active?view.records[ownID][shown?.species]:null;
  if(!!r.active!==active||!!earlier.active!==active||active&&(!shown||family(shown.species)!==family(native.id)))fail('own active slot mismatch');
  if(active&&(!observed||observed.fainted||observed.replaced||observed.suppressed||observed.volatiles?.gastroacid))fail('unverified active own state');
  if(!megaCompatible(dex,registered,native,r.item,observed))fail('unverified own form transition');
  const points=Object.fromEntries(ST.map(k=>[k,s.evs?.[k]??0])),set={nature:s.nature,evs:points},nature=dex.natures.get(set.nature);
  const hm=/^(\d+)\/(\d+)(?: ([a-z]+))?$/.exec(r.condition||'');
  if(!hm||+hm[1]<=0||+hm[1]>+hm[2]||(+hm[2]!==T1.stat(native,set,nature,'hp')&&native.baseStats.hp!==1))fail('own HP/stat mismatch');
  for(const k of ST.slice(1))if(r.stats?.[k]!==T1.stat(native,set,nature,k))fail('own current stat mismatch '+native.id+' '+k);
  const moves=s.moves.map(id);
  if(JSON.stringify(moves)!==JSON.stringify(r.moves.map(id)))fail('own move set changed');
  const priorMoves=old.active[j]?.moves,currentMoves=req.active[j]?.moves;
  if(active&&!r.commanding&&!currentMoves)fail('current active PP unavailable');
  if(currentMoves&&JSON.stringify(currentMoves.map(x=>id(x.id)))!==JSON.stringify(moves))fail('pruned/called/recharge current move list unresolved');
  if(active&&r.commanding&&currentMoves==null&&priorMoves!=null)fail('newly swallowed passenger PP not established');
  const actorPrefix=ownID+'ab'[j]+': ';
  const ownEvents=active?suffix.filter(l=>l.split('|')[2]?.startsWith(actorPrefix)):[];
  if(ownEvents.some(l=>/^\|move\|/.test(l)&&l.includes('|[from]')))fail('called/external own move action count unverified');
  const natural=ownEvents.filter(l=>/^\|(move|cant)\|/.test(l));
  const chosen=h.acceptedCommand.split(', ')[j]||'pass';
  if(active&&!r.commanding&&(/^move /.test(chosen)?natural.length!==1:natural.length!==0))fail('prior natural own action not corroborated once');
  if(natural.length>1)fail('multiple natural own actions unverified');
  const last=natural.find(l=>l.startsWith('|move|'))?.split('|')[3],lastMove=last?id(last):undefined;
  if(lastMove&&!moves.includes(lastMove))fail('called own move differs from known slots');
  const moveSlots=moves.map((m,k)=>{
   const max=T1.pp(dex.moves.get(m)),v=currentMoves?.[k];
   if(v&&(!Number.isInteger(v.pp)||v.pp<0||v.pp>max||v.maxpp!==max))fail('own exact active PP invalid');
   // Original bench never entered; swallowed initially and still may have
   // no visible move request, hence exact full PP only if no own action.
   if(!v&&active&&!r.commanding)fail('own PP unavailable');
   if(!v&&natural.length)fail('unseen PP after move');
   return {id:m,pp:v?v.pp:max,maxpp:max};
  });
  const volatiles={...(observed?.volatiles||{})},pair=view.pairs[ownID];
  if(r.commanding){if(!pair||pair.partner!==observed)fail('unproved Commander passenger');volatiles.commanding={};}
  if(pair?.host===observed)volatiles.commanded={};
  if(!r.item&&r.ability==='unburden'&&observed?.lost)volatiles.unburden={};
  if(observed?.guardTurn===1&&observed.guardChain)volatiles.stall={};
  if(lastMove&&['choiceband','choicespecs','choicescarf'].includes(r.item)&&r.item===earlier.item)volatiles.choicelock={};
  const ff=fv.records[ownID]?.[native.id]?.volatiles?.flashfire;if(ff){delete volatiles.abilityflashfire;volatiles.flashfire={};}
  if(volatiles.encore){
   const lock=observed.volatiles.encore,remaining=lock.remaining;
   if(!Array.isArray(remaining)||remaining.length!==2||remaining[0]!==remaining[1]||remaining[0]<=0||!lock.move)fail('Encore duration/last move not precisely established');
   volatiles.encore={move:lock.move,duration:remaining[0]};
  }
  return {species:native,set,item:r.item,ability:r.ability,moveSlots,hp:+hm[1],maxhp:+hm[2],fainted:false,isActive:active,status:hm[3]||'',boosts:Object.fromEntries(BOOST.map(k=>[k,observed?.boosts?.[k]||0])),activeMoveActions:active?natural.length:0,volatiles,lastMove:lastMove?{id:lastMove}:undefined,ignoringAbility:()=>false};
 });
 const own={id:ownID,active:ownmons.slice(0,2),pokemon:ownmons,activeRequest:req,requestState:'move'},facade={dex,sides:seat?[undefined,own]:[own,undefined]};
 const result=buildSample({b:facade,i:seat,ownTeam:ownRegistration,revision,lines});
 if(!result.sample||result.unsupported)fail(result.unsupported||'public reconstruction failed');return {...result,own,lines,legal:menu(req)};
}
module.exports={project,megaCompatible};
