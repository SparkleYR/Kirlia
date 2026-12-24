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
function publicActions(dex,ownID,old,suffix){
 const family=s=>id(dex.species.get(s).baseSpecies),by=new Map(old.side.pokemon.map((m,j)=>[family(m.details.split(',')[0]),{old:m,oldIndex:j,active:j<2,entries:j<2?1:0,actions:0,last:null,departed:false,fainted:false}])),slots=old.side.pokemon.slice(0,2).map(m=>family(m.details.split(',')[0]));
 for(const l of suffix){
  const [,k,who,arg]=l.split('|'),slot=new RegExp('^'+ownID+'([ab]):').exec(who||'');if(!slot)continue;
  const j=slot[1]==='a'?0:1,previous=by.get(slots[j]);if(!previous)fail('own public slot identity missing');
  if(['replace','swap','-transform'].includes(k))fail('ambiguous or transformed own slot');
  if(k==='switch'||k==='drag'){
   const incoming=family(arg?.split(',')[0]),record=by.get(incoming);if(!record||record.active||record.entries)fail('same-turn reentry or unknown own member');
   previous.active=false;previous.departed=true;previous.last=null;record.active=true;record.entries=1;record.actions=0;record.last=null;slots[j]=incoming;
  }else if(k==='faint'){previous.fainted=true;previous.active=false;previous.last=null;}
  else if(k==='move'||k==='cant'){
   if(l.includes('|[from]')&&k==='move')fail('called/external own move action count unverified');
   previous.actions++;if(previous.actions>1)fail('multiple natural own actions unverified');
   if(k==='move')previous.last=id(arg);
  }
 }
 return {by,slots};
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
 // Existing direct native projection lacks these dynamic mechanics. They
 // remain explicit unsupported until separate exact native proof, on EITHER
 // side. No smoothing protocol differences to force parity.
 if(suffix.some(l=>/\|typechange\||\|typeadd\|/.test(l)))fail('public dynamic typing awaiting corrected native projection');
 if(suffix.some(l=>/\[partiallytrapped\]|\|move: (?:Fire Spin|Whirlpool|Sand Tomb|Wrap|Bind|Infestation|Magma Storm|Thunder Cage|Snap Trap)\|/i.test(l)))fail('public binding/residual awaiting corrected native projection');
 if(suffix.some(l=>new RegExp('^\\|(?:replace|swap|\\-transform)\\|'+ownID).test(l)))fail('own re-identity/slot swap unverified');
 const n=normalize(lines),view=reduce(dex,n.lines,seat,ownRegistration),fn=F.normalize(lines),fv=F.reduce(dex,fn.lines,seat,ownRegistration);
 if(n.issues.length||view.issues.length||fn.issues.length||fv.issues.length||view.turn!==2)fail('public state issues');
 const family=s=>id(dex.species.get(s).baseSpecies),roster=new Map(ownRegistration.map(m=>[family(m.species),m]));
 if(roster.size!==6||roster.has(''))fail('ambiguous own registration');
 // Prove the first observation was itself a qualified pristine T1 frame.
 T1.project(owner,{seat,turn:1,publicPrefix:prior,ownRequest:old,ownRegistration},revision);
 const history=publicActions(dex,ownID,old,suffix),ppEffect=suffix.some(l=>/Spite|Eerie Spell|Grudge|Leppa Berry|PP restored/i.test(l));
 const ownmons=req.side.pokemon.map((r,j)=>{
  const display=r.details.split(',')[0],fam=family(display),s=roster.get(fam),hist=history.by.get(fam),earlier=hist?.old;
  if(!s||!hist||!earlier)fail('own selected family changed or unregistered');
  const registered=dex.species.get(s.species),species=dex.species.get(display);
  if(!registered.exists||!species.exists||family(species.id)!==family(registered.id))fail('own species/form');
  const native=registered.id===species.id||id(registered.baseSpecies)===species.id?registered:species;
  const active=j<2,fainted=r.condition==='0 fnt',shown=active?n.raw[ownID+'ab'[j]]:null,observed=Object.values(view.records[ownID]).find(x=>family(x.species)===fam);
  if(!!r.active!==active||active&&(!shown||family(shown.species)!==fam||history.slots[j]!==fam)||hist.active!==active)fail('own active slot mismatch');
  if(active&&(!observed||observed.fainted||observed.replaced||observed.suppressed||observed.volatiles?.gastroacid))fail('unverified active own state');
  if(fainted&&(!hist.fainted||!hist.departed||active||!observed?.fainted))fail('own faint/replacement not exact');
  if(!megaCompatible(dex,registered,native,r.item,observed))fail('unverified own form transition');
  const points=Object.fromEntries(ST.map(k=>[k,s.evs?.[k]??0])),set={nature:s.nature,evs:points},nature=dex.natures.get(set.nature);
  const hm=fainted?['',0,T1.stat(native,set,nature,'hp'),'']:/^(\d+)\/(\d+)(?: ([a-z]+))?$/.exec(r.condition||'');
  if(!hm||!fainted&&+hm[1]<=0||+hm[1]>+hm[2]||(+hm[2]!==T1.stat(native,set,nature,'hp')&&native.baseStats.hp!==1))fail('own HP/stat mismatch');
  for(const k of ST.slice(1))if(r.stats?.[k]!==T1.stat(native,set,nature,k))fail('own current stat mismatch '+native.id+' '+k);
  const moves=s.moves.map(id);
  if(JSON.stringify(moves)!==JSON.stringify(r.moves.map(id)))fail('own move set changed');
  const priorMoves=old.active[hist.oldIndex]?.moves,currentMoves=req.active[j]?.moves;
  if(active&&!r.commanding&&!currentMoves)fail('current active PP unavailable');
  if(currentMoves&&JSON.stringify(currentMoves.map(x=>id(x.id)))!==JSON.stringify(moves))fail('pruned/called/recharge current move list unresolved');
  if(active&&r.commanding&&currentMoves==null&&hist.oldIndex<2&&priorMoves!=null)fail('newly swallowed passenger PP not established');
  const chosen=hist.oldIndex<2?(h.acceptedCommand.split(', ')[hist.oldIndex]||'pass'):'pass';
  if(active&&hist.oldIndex<2&&!hist.departed&&!r.commanding&&(/^move /.test(chosen)?hist.actions!==1:hist.actions!==0))fail('prior natural own action not corroborated once');
  const lastMove=hist.last||undefined;
  if(lastMove&&!moves.includes(lastMove))fail('called own move differs from known slots');
  if(!active&&!fainted&&hist.entries&&(hist.actions||ppEffect))fail('previously active living bench PP not observed after possible use/loss');
  const moveSlots=fainted?[]:moves.map((m,k)=>{
   const max=T1.pp(dex.moves.get(m)),v=active?currentMoves?.[k]:hist.entries?priorMoves?.[k]:null;
   if(v&&(!Number.isInteger(v.pp)||v.pp<0||v.pp>max||v.maxpp!==max))fail('own exact visible PP invalid/unknown');
   if(!v&&active&&!r.commanding)fail('own PP unavailable');
   if(!v&&hist.actions)fail('unseen PP after move');
   return {id:m,pp:v?v.pp:max,maxpp:max};
  });
  const volatiles=active?{...(observed?.volatiles||{})}:{},pair=view.pairs[ownID];
  if(r.commanding){if(!pair||pair.partner!==observed)fail('unproved Commander passenger');volatiles.commanding={};}
  if(active&&pair?.host===observed)volatiles.commanded={};
  if(active&&!r.item&&r.ability==='unburden'&&observed?.lost)volatiles.unburden={};
  if(active&&observed?.guardTurn===1&&observed.guardChain)volatiles.stall={};
  if(active&&lastMove&&['choiceband','choicespecs','choicescarf'].includes(r.item)&&r.item===earlier.item)volatiles.choicelock={};
  const ff=fv.records[ownID]?.[native.id]?.volatiles?.flashfire;if(active&&ff){delete volatiles.abilityflashfire;volatiles.flashfire={};}
  if(volatiles.encore){
   const lock=observed.volatiles.encore,remaining=lock.remaining;
   if(!Array.isArray(remaining)||remaining.length!==2||remaining[0]!==remaining[1]||remaining[0]<=0||!lock.move)fail('Encore duration/last move not precisely established');
   volatiles.encore={move:lock.move,duration:remaining[0]};
  }
  return {species:native,set,item:r.item,ability:r.ability,moveSlots,hp:+hm[1],maxhp:+hm[2],fainted,isActive:active,status:hm[3]||'',boosts:Object.fromEntries(BOOST.map(k=>[k,active?(observed?.boosts?.[k]||0):0])),activeMoveActions:hist.actions,volatiles,lastMove:lastMove?{id:lastMove}:undefined,ignoringAbility:()=>false};
 });
 const own={id:ownID,active:ownmons.slice(0,2),pokemon:ownmons,activeRequest:req,requestState:'move'},facade={dex,sides:seat?[undefined,own]:[own,undefined]};
 const result=buildSample({b:facade,i:seat,ownTeam:ownRegistration,revision,lines});
 if(!result.sample||result.unsupported)fail(result.unsupported||'public reconstruction failed');return {...result,own,lines,legal:menu(req)};
}
module.exports={project,megaCompatible};
