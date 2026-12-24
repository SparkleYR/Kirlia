'use strict';
// M-D local practice. Only an already declassified spectator prefix, our own
// registration and our own move request cross the analysis boundary. Never pass
// the running Battle: every calculation below uses a separate synthetic world.
const {board}=require('../../tools/offline_arena.cjs');
const {runtime,PIN}=require('./runtime.cjs');
// Explicit candidate-only reconstruction and position hydration.
const {normalize,reduce}=require('../md_rule_audit/flashfire_adapter.cjs');
const E=require('../meta_public_effects/public-effects.cjs'),EffectView=require('./effects-view.cjs');
const id=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const ST=['hp','atk','def','spa','spd','spe'];
const freshMoves=new Set(['fakeout','firstimpression']);
const lastItems=new Set(['laggingtail','fullincense','ironball','quickclaw','custapberry']);
let defaultOwner;
function base(dex,s){return id(dex.species.get(s).baseSpecies);}
function cells(){return {turn:0,phase:'waiting',headline:'Waiting for a local practice position.',confirmed:[],possible:[],ruledOut:[],unknown:[],speed:[],damage:[],scenarios:[],hypotheses:[],currentEffects:null,coverage:{registrations:{},speedProjected:0,damageWorlds:0,damageCandidates:0}};}
function expectedForm(dex,sp,item){const s=dex.species.get(sp);return id(dex.items.get(item).megaStone?.[s.name]);}
const prettyName=(dex,x)=>dex.species.get(x).name;
const timed=(arr,ms)=>({...arr,elapsedMs:Math.round((performance.now()-ms)*100)/100});
// A publicly consumed White Herb identifies the formerly held item, not
// the present item. A prior hand-off (Trick, Thief etc.) breaks that link.
function itemHistory(dex,lines){
 const slots={},ledger={};
 for(const line of lines){
  const [,kind,who,what,...tags]=line.split('|'),slot=who?.split(':')[0];if(!/^p[12][ab]$/.test(slot||''))continue;
  if(['switch','drag','replace','detailschange','-formechange'].includes(kind))slots[slot]=slot.slice(0,2)+'/'+base(dex,what.split(',')[0]);
  const key=slots[slot];if(!key)continue;const h=ledger[key]??={changed:false,initial:null};
  if(kind==='-item'){
   const transfer=tags.some(x=>/\[from\] (?:move|ability): (?:Trick|Switcheroo|Thief|Covet|Pickpocket|Magician|Bestow|Symbiosis|Harvest|Recycle)/i.test(x));
   if(transfer)h.changed=true;else if(!h.changed)h.initial=id(what);
  }
  if(kind==='-enditem'&&!h.changed&&!h.initial)h.initial=id(what);
 }
 return ledger;
}
function branches(dex,prior,r,slot,spent){
 const s=dex.species.get(r.species),rows=prior.species?.[base(dex,s.id)]?.sets??[];
 const out=[];
 for(const [registrationId,row] of rows.entries()){
  const src=dex.species.get(row.species);
  if(!src.exists||!Array.isArray(row.moves)||!Number.isSafeInteger(row.count)||row.count<1)continue;
  // Reject a false association in the evidence file, including evolution on
  // the wrong stone. Ordinary alternate forms (Rotom appliances) are distinct.
  const item=id(row.item),registeredForm=id(row.formOnMega)||null;
  if(registeredForm&&registeredForm!==expectedForm(dex,src.id,item))continue;
  if(s.isMega ? registeredForm!==s.id : src.id!==s.id)continue;
  if(r.itemEvidence?.initial&&r.itemEvidence.initial!==item)continue;
  if(r.item!=null&&r.item!==''&&id(r.item)!==item&&!r.itemEvidence?.changed)continue;
  if(!s.isMega&&r.ability&&!r.suppressed&&!r.replaced&&row.ability&&id(row.ability)!==id(r.ability))continue;
  const moves=row.moves.map(id);
  if(r.moves.some(m=>!moves.includes(m)))continue;
  const options=s.isMega?[s.id]:[s.id,...(!spent&&r.item!==''&&registeredForm?[registeredForm]:[])];
  for(const form of options){
   const evolve=form!==s.id;
   out.push({slot,species:src.id,form,canMega:evolve,item:r.item!=null?id(r.item):item,registeredItem:item,registrationId,
    ability:r.suppressed?'noability':r.replaced?r.ability||null:(s.isMega||evolve)?id(dex.species.get(form).abilities['0']):id(r.ability||row.ability)||null,
    registeredAbility:id(row.ability)||null,nature:row.nature?id(row.nature):null,moves,
    sp:row.sp||null,registrationCount:row.count,events:row.events??{},speed:null,
    formSource:s.isMega?'observed':evolve?'conditional-mega':'current',
    condition:s.isMega?'observed form':evolve?'if it Mega Evolves now':registeredForm?'if it does not Mega Evolve this turn':'current form'});
  }
 }
 return out.sort((a,b)=>b.registrationCount-a.registrationCount||Number(b.canMega)-Number(a.canMega)||a.form.localeCompare(b.form)||a.item.localeCompare(b.item));
}
function ledg(r,turn){
 const vol={...r.volatiles};
 if(r.lost)vol.itemlost=r.lost;
 // Do not hydrate completed one-turn Protect as an effective current shield.
 delete vol.protect;
 return {hp:r.hp,status:r.status,boosts:{...r.boosts},last_move:r.last_move,
  volatiles:vol,item_active:r.item===''?false:undefined,protected_turn:r.guardTurn,protect_chain:r.guardChain,
  active_turns:r.active&&!r.used&&r.entry>=turn-1?0:Math.max(1,turn-Math.max(1,r.entry??turn))};
}
function regSet(dex,row,species,r,req){
 const s=dex.species.get(species);
 return {species:s.id,ability:r?.suppressed?'noability':id(r?.ability||req?.ability||(s.isMega?s.abilities['0']:row.ability)),
  item:req&&Object.hasOwn(req,'item')?id(req.item):id(row.item),
  moves:(req?.moves||row.moves||[]).map(id),nature:row.nature||'Serious',evs:row.evs||row.sp||{}};
}
function foeSet(dex,h,r){
 const s=dex.species.get(r.species);
 return {species:s.id,item:h.item,ability:r.suppressed?'noability':id(r.ability||(s.isMega?s.abilities['0']:h.registeredAbility)),
  moves:h.moves,nature:h.nature||'Serious',evs:h.sp||{}};
}
function canUse(b,m,move){
 if(m.volatiles.commanding||m.fainted||m.hp===0)return false;
 if(freshMoves.has(move)&&m.activeMoveActions>0)return false;
 if(m.volatiles.encore?.move&&m.volatiles.encore.move!==move)return false;
 if(m.volatiles.choicelock?.move&&m.volatiles.choicelock.move!==move&&!m.ignoringItem())return false;
 const slot=m.moveSlots.find(s=>s.id===move);
 return !!slot&&slot.pp>0&&!slot.disabled;
}
function applyMegas(b,side,forms){
 for(const [slot,form] of forms.entries()){
  if(!form)continue;const m=b.sides[side].active[slot];
  if(!m||id(m.canMegaEvo)!==form||!b.actions.runMegaEvo(m)||m.species.id!==form)throw Error('Native Mega branch could not be verified: '+form);
 }
}
// Recalculate unknown Speed points with the native formula, in the full
// synthetic field. Input points are Champions 0..32, NOT conventional EVs.
function spd(b,m,h){
 if(m.volatiles.commanding)return null;
 const stored=m.storedStats.spe,vals=[],byPoint=[];
 try{
  const ns=h.nature?[h.nature]:['Brave','Timid'];
  for(const nature of ns)for(const spe of h.sp?[h.sp.spe??0]:h.nature?Array.from({length:33},(_,i)=>i):[0,32]){
   const spread={...m.set,evs:{...m.set.evs,spe},nature};
   m.storedStats.spe=b.spreadModify(m.species.baseStats,spread).spe;
   const v=m.getStat('spe');vals.push(v);
   if(h.nature&&!h.sp)byPoint.push(v);
  }
 }finally{m.storedStats.spe=stored;}
 return {min:Math.min(...vals),max:Math.max(...vals),byPoint};
}
function prio(b,m,dest,move){const v=b.dex.getActiveMove(move);
 return b.runEvent('ModifyPriority',m,dest,v,b.singleEvent('ModifyPriority',v,null,m,dest,null,v.priority));}
const active=m=>m&&!m.fainted&&m.hp>0&&!m.volatiles.commanding;
const directTargets=new Set(['normal','any','adjacentFoe','allAdjacent','allAdjacentFoes','randomNormal']);
// A cloned counterfactual is mandatory. TryHit on a different roll must not
// consume berries or set ability state in the baseline or in the other roll.
// Untimed, complementary legal stress spreads only when the event sheet
// does not publish points. These are *not* fabricated tournament builds.
// At most 64 points are needed to stress HP and one relevant attacking or
// defending stat; the remaining points are immaterial to this direct hit.
// Other HP-dependent moves, criticals, multihits and undocumented modifiers
// must not be inferred to be bounded outside these explicit samples.
function stressPoints(w,mon,relative,move,roll,h){
 if(!h||h.sp||!['Physical','Special'].includes(move.category))return null;
 if(move.overrideOffensivePokemon||move.usesTargetOffensive||move.basePowerCallback&&!['dragonenergy','waterspout','eruption'].includes(move.id))return null;
 const atk=move.overrideOffensiveStat||(move.category==='Physical'?'atk':'spa');
 const def=move.overrideDefensiveStat||(move.category==='Physical'?'def':'spd');
 const st=relative==='attacker'?atk:def;
 if(!['atk','spa','def','spd'].includes(st))return null;
 const high=relative==='attacker'?roll===0:roll===15;
 const inc={atk:'Adamant',def:'Bold',spa:'Modest',spd:'Calm'},dec={atk:'Modest',def:'Lonely',spa:'Adamant',spd:'Naughty'};
 const nature=h.nature||(high?inc:dec)[st];
 const evs=Object.fromEntries(ST.map(k=>[k,0]));
 // Spend the remaining legal budget without changing these relevant stats
 // where possible. 32+32+2 and 0/0 on the two relevant axes are both legal.
 evs.hp=high?32:0;evs[st]=high?32:0;
 let left=66-evs.hp-evs[st];
 for(const k of ST.filter(k=>k!=='hp'&&k!==st)){const n=Math.min(32,left);evs[k]=n;left-=n;}
 const frac=mon.hp/mon.maxhp,set={...mon.set,nature,evs},stats=w.spreadModify(mon.species.baseStats,set);
 for(const k of ST.slice(1))mon.storedStats[k]=stats[k];
 mon.maxhp=stats.hp;mon.baseMaxhp=stats.hp;mon.hp=Math.max(1,Math.round(frac*stats.hp));
 return true;
}
function hit(owner,b,team,slot,targetSlot,mid,roll,help=false,h=null){
 const w=owner.clone(b);
 try{
  const m=w.sides[team].active[slot],t=w.sides[1-team].active[targetSlot];
  if(!active(m)||!active(t))return null;
  if(['protean','libero'].includes(m.ability)&&!m.ignoringAbility()&&!m.abilityState[m.ability])return null;
  let v=w.dex.getActiveMove(mid);
  if(v.category==='Status'||!directTargets.has(v.target)||v.multihit||v.ohko||v.damageCallback||
     v.flags.futuremove||v.flags.charge||['counter','mirrorcoat','endeavor','bide','metalburst','finalgambit','beatup','present','magnitude'].includes(mid))return null;
  const stressed=stressPoints(w,team?m:t,team?'attacker':'defender',v,roll,h);
  if(help){
   const ally=w.sides[team].active.find(a=>active(a)&&a!==m);if(!ally||!canUse(w,ally,'helpinghand'))return null;
   if(!m.addVolatile('helpinghand',ally,w.dex.moves.get('helpinghand')))return null;
  }
  w.setActiveMove(v,m,t);
  w.singleEvent('ModifyType',v,null,m,t,v,v);w.singleEvent('ModifyMove',v,null,m,t,v,v);
  v=w.runEvent('ModifyType',m,t,v,v);if(!v)return null;v=w.runEvent('ModifyMove',m,t,v,v);if(!v||v.category==='Status')return null;
  const p=prio(w,m,t,mid);v.priority=p;
  const targets=m.getMoveTargets(v,t).targets;
  const tryMove=w.singleEvent('TryMove',v,null,m,t,v)&&w.runEvent('TryMove',m,t,v);
  // Damage is a conditional on-hit noncritical hit, *not* the probability
  // of acting, connecting, surviving Sash, breaking a substitute or KO'ing.
  v.willCrit=v.willCrit===true;
  v.spreadHit=targets.length>1&&!v.smartTarget;
  const gated=tryMove&&targets.includes(t)&&w.actions.hitStepInvulnerabilityEvent([t],m,v)[0]&&w.runEvent('TryHit',t,m,v)&&w.actions.hitStepTryImmunity([t],m,v)[0];
  w.randomizer=n=>Math.floor(n*(100-roll)/100);
  const val=!gated?0:w.actions.getDamage(m,t,v,true);
  if(val===undefined)return null;
  return {pct:100*(Number(val)||0)/t.maxhp,priority:p,type:v.type,stressed};
 }finally{w.destroy();}
}
function analyze({publicLines,ownRegistration,ownRequest={},seat=0,prior,owner}={}){
 const begin=performance.now(),out=cells(),end=()=>timed(out,begin);
 if(![0,1].includes(seat)||!Array.isArray(ownRegistration)||!Array.isArray(publicLines))throw Error('Local spectator prefix and own registered team required');
 const own='p'+(seat+1),foe='p'+(2-seat),sideids=[own,foe];
 if(ownRequest?.side?.id&&ownRequest.side.id!==own)throw Error('Wrong seat: refused non-owner request');
 if(publicLines.some(l=>typeof l!=='string'||/^\|(split|request|sideupdate|updatepoke|choice)\|/.test(l)))throw Error('Private channel rejected; use spectator extractChannelMessages channel 0');
 owner??=defaultOwner??=runtime();
 if(owner.formatId!=='gen9championsvgc2026regmd'||owner.runtime.revision!==PIN)throw Error('Exact corrected 7aa M-D runtime required');
 const dex=owner.sim.Dex.mod('champions');
 if(prior===undefined){try{prior=require('../meta_only/observed-sets.json');}catch{out.unknown.push('No vetted M-D registrations installed. No generic or M-C sets substituted.');prior={};}}
 const norm=normalize(publicLines),view=reduce(dex,norm.lines,seat,ownRegistration),visible=board(norm.lines);
 out.turn=view.turn;out.phase=publicLines.some(l=>/^\|(win\||tie(?:\||$))/.test(l))?'finished':ownRequest.teamPreview?'preview':ownRequest.forceSwitch?'replacement':view.turn?'turn':'waiting';
 if(out.phase==='finished'){out.headline='Local practice complete.';return end();}
 const itemHist=itemHistory(dex,norm.lines);
 const activeRows=sideids.map(s=>['a','b'].map(x=>{
  const slot=s+x,tid=norm.raw[slot]?.species,r=view.records[s]?.[tid];
  if(r)r.itemEvidence=itemHist[s+'/'+base(dex,r.species)];
  return r&&r.active&&!r.fainted?{slot,r}:null;
 }).filter(Boolean));
 out.unknown.push(...new Set([...norm.issues,...view.issues]));
 if(out.phase==='preview'){
  out.headline='Opponent preview: registered forms are possibilities, not reveals.';
  for(const species of visible.six[foe]){
   const r={species:id(species),item:null,moves:[]};
   const h=branches(dex,prior,r,'preview',false);out.hypotheses.push(...h);
   const z=h.filter(v=>v.canMega);if(z.length)out.possible.push(prettyName(dex,r.species)+': registered Mega options include '+[...new Set(z.map(v=>prettyName(dex,v.form)))].join(', ')+'.');
   if(!h.length)out.unknown.push(species+': no matching tournament registration.');
  }
  return end();
 }
 if(!activeRows[0].length||!activeRows[1].length){out.headline='Active field not yet identified.';return end();}
 // Only an ordinary move boundary may establish current type/binding state.
 // Replacement/finished phases never retain a previous numerical forecast.
 const effects=out.phase==='turn'?EffectView.get(owner,{publicLines,seat,ownRegistration,ownRequest}):null;
 if(effects){
  out.currentEffects=effects.view;
  if(effects.proof&&!effects.proof.issues.length){
   for(const t of effects.proof.type){const r=activeRows.flat().find(a=>a.slot===t.slot)?.r;if(r&&r.species===t.species){r.ability=t.ability;r.ability_evidence='public type activation';}}
  }
 }
 const hs=activeRows[1].map(({r,slot})=>{
  const h=branches(dex,prior,r,slot,view.foeMega);out.hypotheses.push(...h);
  const sigs=new Map(h.map(x=>[x.registrationId,x.registrationCount]));
  // Two candidate evolution choices never double the number of registrations.
  out.coverage.registrations[slot]={compatible:[...sigs.values()].reduce((a,b)=>a+b,0),all:prior.species?.[base(dex,r.species)]?.total||0};
  const forms=[...new Set(h.filter(q=>q.canMega).map(q=>prettyName(dex,q.form)))];
  if(forms.length)out.possible.push(prettyName(dex,r.species)+' can Mega Evolve before attacks: '+forms.join(' or ')+'. Remaining unevolved is a different branch on the same stone.');
  if(!h.length)out.unknown.push(prettyName(dex,r.species)+': no source-backed set compatible with the public evidence. No default set invented.');
  return h;
 });
 for(const e of Object.values(view.field))out.confirmed.push('Field: '+(dex.conditions.get(e.id).name||e.id)+(e.remaining?' ('+[...new Set(e.remaining)].join('–')+' turns remaining)':'')+'.');
 if(view.field.trickroom)out.confirmed.push('Trick Room reverses ordinary Speed order within a priority bracket; it does not reverse priority brackets.');
 for(const [i,side] of sideids.entries()){
  if(view.sides[i?'opponent':'own']?.tailwind)out.confirmed.push((i?'Opponent':'Your side')+' has Tailwind.');
  const pair=view.pairs[side];if(pair)out.ruledOut.push(prettyName(dex,pair.partner.species)+' cannot act or be hit separately while inside '+prettyName(dex,pair.host.species)+'.');
  for(const {r} of activeRows[i]){
   const name=prettyName(dex,r.species),m=ledg(r,view.turn);
   if(dex.species.get(r.species).isMega)out.confirmed.push(name+' is already Mega Evolved.');
   if(r.volatiles?.flashfire?.source==='public-flash-fire-start')out.confirmed.unshift(name+' has the publicly witnessed Fire Boost for this stay, retained through evolution until the effect ends or it leaves.');
   if(r.guardTurn===view.turn-1&&r.guardChain>0)out.possible.push(name+': another consecutive protection attempt has a 1/'+Math.min(729,3**r.guardChain)+' native success check, not guaranteed protection.');
   if(m.active_turns>0&&(r.moves.includes('fakeout')||(!i&&ownRegistration.find(x=>base(dex,x.species)===base(dex,r.species))?.moves?.map(id).includes('fakeout'))||(i&&hs.some(xs=>xs.some(x=>x.slot.startsWith(side)&&x.species===base(dex,r.species)&&x.moves.includes('fakeout'))))))
    out.ruledOut.push(name+' cannot successfully use Fake Out on this unchanged field; it has spent its first action opportunity after entry.');
  }
 }
 for(const [k,q] of (ownRequest.active||[]).entries()){
  if(!q)continue;const withheld=(q.moves||[]).filter(m=>m.disabled).map(m=>dex.moves.get(m.id||m.move).name);
  if(withheld.length){const row=ownRequest.side?.pokemon?.[k],label=row?.details?.split(',')[0]||'Own slot '+(k+1);
   out.confirmed.unshift(label+' current own request marks unavailable: '+withheld.join(', ')+'.');}
 }
 out.headline=out.phase==='replacement'?'A replacement is required before the next attack.':'Possible lines for this practice turn';
 if(out.phase==='replacement')return end();
 if(out.unknown.length&&norm.issues.concat(view.issues).length){out.unknown.push('Native ranges withheld on an ambiguous public reconstruction.');return end();}
 if(!effects?.proof||effects.view.withheld){out.unknown.unshift('Numerical projections withheld because current public type/binding state is incomplete or ambiguous.');return end();}
 const proof=effects.proof,assignment=E.variants(proof)[0];
 const unsafe=activeRows.flatMap(side=>side.flatMap(({r,slot})=>Object.keys(r.volatiles).filter(k=>(k==='typechange'&&!proof.type.some(t=>t.slot===slot&&t.species===r.species))||(k==='partiallytrapped'&&!proof.binding.some(t=>t.slot===slot&&t.species===r.species))||['typeadd','powertrick','slowstart','embargo','transform','autotomize','speedSwap','powersplit','guardsplit','magnetrise','telekinesis','smackdown'].includes(k)).map(k=>prettyName(dex,r.species)+': '+k)));
 if(unsafe.length){out.unknown.push('Unverified active modifiers; numerical projections withheld: '+unsafe.join(', '));return end();}
 const ownOffered=activeRows[0].map(({slot})=>{
  const q=ownRequest.active?.[slot.endsWith('b')?1:0];
  return q?.moves?new Set(q.moves.filter(m=>!m.disabled).map(m=>id(m.id||m.move))):null;
 });
 const offered=(team,slot,mid)=>team!==0||ownOffered[slot]===null||ownOffered[slot]===undefined||ownOffered[slot].has(mid);
 if([...activeRows[0].map(({r})=>r),...activeRows[1].map(({r})=>r)].some(r=>Object.values(dex.species.get(r.species).abilities||{}).map(id).some(a=>['protean','libero'].includes(a))&&!proof.type.some(t=>t.species===r.species)))out.unknown.push('Outgoing on-hit ranges are withheld for an unsuppressed, still-unspent Protean/Libero possibility: the move-preparation type change has not been projected.');
 const ownSets=activeRows[0].map(({r})=>{
  const row=ownRegistration.find(x=>id(x.species)===r.species||dex.species.get(r.species).isMega&&base(dex,x.species)===base(dex,r.species));
  if(!row)return null;const req=ownRequest.side?.pokemon?.find(x=>x.active&&id(x.details?.split(',')[0])===r.species);
  return regSet(dex,row,r.species,r,req);
 });
 if(ownSets.some(x=>!x)){out.unknown.push('Own active registration missing: native projections withheld.');return end();}
 const ledger={turn:view.turn,field:view.field,sides:view.sides,pokemon:{},interactions:{}};
 for(const [i,side] of sideids.entries()){
  const key=i?'opponent':'own';ledger.pokemon[key]=Object.fromEntries(activeRows[i].map(({r})=>[r.species,ledg(r,view.turn)]));
  if(view.pairs[side])ledger.interactions[key]={host:view.pairs[side].host.species,partner:view.pairs[side].partner.species};
 }
 // Public HP is displayed in rounded bars. Our request may refine our own
 // health; it is never consulted for the opponent.
 for(const o of ownRequest.side?.pokemon||[]){
  const s=id(o.details?.split(',')[0]);if(!o.active||!ledger.pokemon.own[s])continue;
  const m=/^(\d+)\/(\d+)/.exec(o.condition||'');if(m&&+m[2])ledger.pokemon.own[s].hp=+m[1]/+m[2];
 }
 const lanes=[],worlds=[],worldKeys=new Set(),seenSpeed=new Map(),damageMap=new Map(),scenarioTexts=new Set();
 const supported=h=>h&&h.ability&&h.moves.length;
 const compatible=(a,b)=>!(a&&b&&((a.canMega&&b.canMega)||(a.item&&a.item===b.item)));
 // First consider every set in isolation with a compatible, sourced partner.
 // Identical native Speed contexts share work; weight remains registration count.
 for(const [i,rows] of hs.entries())for(const h of rows){
  if(!supported(h))continue;
  const chosen=hs.map((xs,j)=>j===i?h:xs.find(q=>supported(q)&&compatible(q,h)&&!q.canMega)||xs.find(q=>supported(q)&&compatible(q,h))||null);
  const indices=chosen.map((q,i)=>q?i:null).filter(i=>i!==null);
  const key=q=>[q.slot,q.form,q.item,q.ability,q.nature,q.sp?.spe??null,q.canMega];
  const spec=JSON.stringify(chosen.map(q=>q?key(q):null));
  lanes.push({i,h,chosen,indices,spec});
  if(chosen.every(Boolean)&&!worldKeys.has(JSON.stringify(chosen))){worldKeys.add(JSON.stringify(chosen));worlds.push(chosen);}
 }
 const make=(hsIn,indices,ownMega=-1)=>{
  const scenario={own:ownSets,opponent:indices.map(i=>foeSet(dex,hsIn[i],activeRows[1][i].r))};
  const b=E.createPosition(owner,scenario,ledger,proof,assignment);
  try{
   if(ownMega>=0)applyMegas(b,0,ownSets.map((m,k)=>k===ownMega?expectedForm(dex,m.species,m.item):null));
   applyMegas(b,1,indices.map(i=>hsIn[i].canMega?hsIn[i].form:null));
   return b;
  }catch(e){b.destroy();throw e;}
 };
 const warn=e=>{const msg='Native projection withheld: '+e.message;if(!out.unknown.includes(msg))out.unknown.push(msg);};
 const ownMega=ownSets.findIndex((m,k)=>{
  const rawSlot=activeRows[0][k].slot.slice(-1)==='b'?1:0;
  return !!expectedForm(dex,m.species,m.item)&&!!ownRequest.active?.[rawSlot]?.canMegaEvo;
 });
 for(const x of lanes){
  let ctxt=seenSpeed.get(x.spec);
  if(!ctxt){
   let b;try{
    b=make(x.chosen,x.indices);
    const capture=()=>({op:x.indices.map((j,k)=>spd(b,b.p2.active[k],x.chosen[j])),
     own:b.p1.active.filter(active).map(m=>({sp:m.species.id,v:m.getStat('spe')}))});
    ctxt=[capture()];
    if(ownMega>=0){
     // If both Megas have immediate effects, their activation order may
     // matter. Evaluate both orders rather than assuming a weather winner.
     applyMegas(b,0,ownSets.map((m,i)=>i===ownMega?expectedForm(dex,m.species,m.item):null));
     ctxt.push(capture());
     if(x.chosen.some(h=>h?.canMega)){
      b.destroy();b=null;b=make(x.chosen,x.indices,ownMega);ctxt.push(capture());
     }
    }
    seenSpeed.set(x.spec,ctxt);
   }catch(e){warn(e);continue;}finally{b?.destroy();}
  }
  const slot=x.indices.indexOf(x.i),cur=ctxt.map(c=>c.op[slot]).filter(Boolean);
  if(!cur.length)continue;
  x.h.speed={min:Math.min(...cur.map(v=>v.min)),max:Math.max(...cur.map(v=>v.max))};out.coverage.speedProjected++;
  x.comparisons=ctxt.flatMap(c=>!c.op[slot]?[]:c.own.map(({sp,v})=>({sp,v,op:c.op[slot]})));
 }
 const speedGroups=new Map();for(const x of lanes){const h=x.h;if(!h.speed)continue;
  const k=[h.slot,h.form,h.item,h.formSource].join('/'),g=speedGroups.get(k)||{h,min:Infinity,max:-Infinity,n:0,partial:false,comp:new Map(),threshold:null};
  g.min=Math.min(g.min,h.speed.min);g.max=Math.max(g.max,h.speed.max);g.n+=h.registrationCount;g.partial||=x.indices.length!==hs.length;speedGroups.set(k,g);
  for(const {sp,v,op} of x.comparisons){
   const key=sp,d=g.comp.get(key)||{values:new Set(),fast:true,slow:true};d.values.add(v);d.fast&&=op.min>v;d.slow&&=op.max<v;g.comp.set(key,d);
   if(!g.threshold&&dex.species.get(sp).isMega&&op.byPoint.length&&op.min<v&&op.max>v){
    const exact=op.byPoint.map((n,i)=>n===v?i:null).filter(v=>v!==null),first=op.byPoint.findIndex(n=>n>v);
    if(first>=0&&op.byPoint.every((n,i,a)=>!i||a[i-1]<=n))g.threshold=dex.natures.get(h.nature).name+' '+prettyName(dex,h.form)+': '+first+' Speed points first exceeds '+prettyName(dex,sp)+' at '+v+(exact.length?' (tie at '+exact.join('/')+')':'')+'.';
   }
  }
 }
 for(const {h,min,max,n,partial,comp,threshold} of speedGroups.values()){
  let order='';for(const [ownSp,d] of comp){const lo=Math.min(...d.values),hi=Math.max(...d.values);
   const rel=d.fast||d.slow?((view.field.trickroom?d.slow:d.fast)?'before':'after'):'can overlap/tie with';
   order+=(order?'; ':' ')+rel+' '+prettyName(dex,ownSp)+' ('+[...new Set([lo,hi])].join('–')+')';}
  out.speed.push({label:prettyName(dex,h.form)+' · '+(dex.items.get(h.item).name||'no item'),min,max,
   note:h.condition+'; '+n+' compatible registration(s). Equal-priority Speed comparison only:'+order+'.'+(threshold?' '+threshold:'')+(partial?' Unknown partner effects omitted.':'')+
    (lastItems.has(h.item)||['prankster','stall','galewings','triage','quickdraw'].includes(h.ability)?' Priority or special ordering can override Speed.':'')});
 }
 if(!worlds.length){out.unknown.push('Complete compatible doubles world unavailable. No native joint or damage estimates.');return end();}
 // Round-robin through distinct opponent forms (rather than a truncated list
 // of almost-identical common builds); speed coverage above is not truncated.
 const unique=(a,key)=>{const seen=new Set();return a.filter(v=>{const k=key(v);if(seen.has(k))return false;seen.add(k);return true;});};
 const spreadWorlds=unique(worlds,w=>w.map(h=>h.form).join('+'));
 const picked=unique([...spreadWorlds,...worlds],w=>w.map(h=>[h.form,h.item,h.moves].join('/')).join('+')).slice(0,4);
 out.coverage.damageCandidates=worlds.length;
 for(const [wi,wh] of picked.entries())for(const om of wi===0&&ownMega>=0?[-1,ownMega]:[-1]){
  let b;try{
   b=make(wh,wh.map((_,i)=>i),om);out.coverage.damageWorlds++;
   const state=wh.map(h=>prettyName(dex,h.form)+' / '+(dex.items.get(h.item).name||'no item')).join(' + ');
   const ownTag=om>=0?'; own Mega this turn':'';
   const partial=wh.some(h=>!h.sp||!h.nature);
   const note=(partial?'Unpublished stats: example uses 0 points in unknown stats, neutral nature if unknown. ':'')+'On-hit, ordinary noncritical damage as % of max HP; before survival items, targeting changes and intervening actions.';
   if(om>=0){const m=b.p1.active[om];out.speed.push({label:'Your '+m.species.name,min:m.getStat('spe'),max:m.getStat('spe'),note:'If it Mega Evolves now, with this opposing field: '+state+'.'});}
   // Partner-based counterfactuals: compare the actual native Speed hook
   // before/after a pending Tailwind, keeping the source, target and sample
   // fixed. Never double Wind or apply Trick Room before it resolves.
   for(const m of b.p2.active.filter(active)){
    const ally=b.p2.active.find(a=>active(a)&&a!==m);
    if(ally&&canUse(b,m,'tailwind')&&!b.p2.sideConditions.tailwind){
     const before=ally.getStat('spe'),p=prio(b,m,m,'tailwind');
     if(b.p2.addSideCondition('tailwind',m,b.dex.moves.get('tailwind'))){
      const after=ally.getStat('spe');b.p2.removeSideCondition('tailwind');
      scenarioTexts.add('If '+m.species.name+' resolves Tailwind (priority '+(p>0?'+':'')+p+') before '+ally.species.name+' acts, its illustrative Speed changes '+before+' → '+after+'. It cannot retroactively change an action already taken.'+(view.field.trickroom?' Trick Room is still active.':''));
     }
    }
    if(canUse(b,m,'trickroom'))scenarioTexts.add(m.species.name+' can attempt Trick Room (priority '+prio(b,m,m,'trickroom')+'). Its reversal only changes later actions, not attacks already taken.');
    if(ally&&canUse(b,m,'fakeout')){
     const target=b.p1.active.find(active),block=target?prio(b,m,target,'fakeout'):3;
     scenarioTexts.add('Fresh '+m.species.name+' can pair Fake Out (priority +'+block+') with '+ally.species.name+'’s action. Acting first does not guarantee a flinch: immunity, protection or switching can spoil the line.');
    }
    if(ally&&canUse(b,m,'protect')&&canUse(b,ally,'protect')&&m.position<ally.position)
     scenarioTexts.add('Both '+m.species.name+' and '+ally.species.name+' have Protect in this compatible pair of registered sets; two protections are a possible response, not a prediction.');
   }
   for(const team of [1,0])for(const [slot,m] of b.sides[team].active.entries()){
    if(!active(m))continue;
    for(const mid of m.moveSlots.map(s=>s.id)){
     if(!offered(team,slot,mid)||!canUse(b,m,mid))continue;
     for(const [ts,t] of b.sides[1-team].active.entries()){
      if(!active(t))continue;
      const ally=b.sides[team].active.find(a=>a!==m&&active(a));
      for(const help of team===1&&ally&&canUse(b,ally,'helpinghand')&&['dragonenergy','eruption','waterspout','heatwave','hypervoice','earthquake','makeitrain','blizzard','rockslide'].includes(mid)?[false,true]:[false]){
       const lo=hit(owner,b,team,slot,ts,mid,15,help,wh[team?slot:ts]);if(!lo)continue;const hi=hit(owner,b,team,slot,ts,mid,0,help,wh[team?slot:ts]);if(!hi)continue;
       const label=(help?'Helping Hand + ':'')+m.species.name+' '+dex.moves.get(mid).name+' → '+t.species.name;
       const key=team+'|'+label+'|'+state+ownTag;
       const min=Math.floor(Math.min(lo.pct,hi.pct)*10)/10,max=Math.ceil(Math.max(lo.pct,hi.pct)*10)/10;
       damageMap.set(key,{side:team?'opponent':'own',actor:m.species.id,target:t.species.id,move:mid,helpingHand:help,priority:lo.priority,label,min,max,note:state+ownTag+'. '+(lo.stressed&&hi.stressed?'Unpublished points: tested legal low/high HP and relevant '+(team?'attacking':'defensive')+' stat allocations with native rolls. Not coverage of every build or future turn. ':'')+(lo.stressed&&hi.stressed?note.slice(note.indexOf('On-hit')):note)});
       if(help&&lo.pct>0)scenarioTexts.add('If '+ally.species.name+' uses Helping Hand and '+m.species.name+' lands '+dex.moves.get(mid).name+' without first losing HP: '+min+'–'+max+'% of '+t.species.name+'’s max HP across the stated damage scenarios. Not a joint-action probability.');
       if(!help&&min===0&&max===0&&Number.isFinite(lo.pct)&&!out.possible.includes(label+': no direct damage in the modeled field.'))out.possible.push(label+': no direct damage in the modeled field.');
      }
     }
    }
   }
  }catch(e){warn(e);}finally{b?.destroy();}
 }
 out.damage=[...damageMap.values()].sort((a,b)=>Number(b.helpingHand)-Number(a.helpingHand)||b.max-a.max||a.label.localeCompare(b.label));
 out.scenarios=[...scenarioTexts];
 if(!out.scenarios.length&&out.damage.length){
  const top=out.damage.find(d=>d.side==='opponent'&&d.max>0);
  if(top)out.scenarios.push(top.label+': '+top.min+'–'+top.max+'% on hit in one registered-set scenario. A switch, protection, HP change or earlier attack can change that line.');
 }
 out.unknown.push('Registration counts describe the source panel, not ladder odds. Unseen sets are not impossible. Damage samples are not a full turn search or an optimal move.');
 return end();
}
module.exports={analyze};
