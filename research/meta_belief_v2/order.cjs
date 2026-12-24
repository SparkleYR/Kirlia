'use strict';
// Pure spectator inference. Model candidate-specific applicability; unsupported
// speed/priority states return NULL, never a guessed speed. Native M-D queue
// re-sorts remaining actions after each action (battle.js 2437-40), so compare
// the later *already pending* actor at the snapshot before the earlier action.
const {normalize,reduce}=require('../../tools/recovery_projection.cjs');
const base=require('../meta_belief/belief.cjs');
const ID=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const fam=(dex,s)=>ID(dex.species.get(s).baseSpecies);
const count=(b,k)=>b[k]=(b[k]||0)+1;
const shift=new Set(['afteryou','quash','instruct','round','firepledge','grasspledge','waterpledge','shelltrap','focuspunch','beakblast','pursuit','bide','skydrop','encore','disable','taunt','torment','imprison','struggle','mefirst']);
const copy=new Set(['transform','mimic','sketch','metronome','copycat','assist','mirrormove','sleeptalk','naturepower']);
const mutations=new Set(['trick','switcheroo','thief','covet','bestow','corrosivegas','recycle','skillswap','entrainment','roleplay','simplebeam','worryseed','gastroacid','doodle']);
const typeChanges=new Set(['soak','reflecttype','magicpowder','trickortreat','forestscurse','conversion','conversion2','camouflage','roost']);
const noSpeed=new Set(['choicescarf','ironball','machobrace','poweranklet','powerband','powerbelt','powerbracer','powerlens','powerweight','utilityumbrella']);
const legalSpeAbilities=new Set(['unburden','swiftswim','chlorophyll','sandrush','slushrush','surgesurfer','quickfeet']);
const frac=new Set(['quickdraw','stall','myceliummight','dancer']);
const fracItem=new Set(['quickclaw','laggingtail','fullincense','custapberry']);
const speedBoost=(raw,n)=>Math.floor(raw*(n>=0?(2+n)/2:2/(2-n)));
function options(dex,ctx,set,point){
 const m=dex.species.get(ctx.form),a=dex.abilities.get(ctx.ability??(m.isMega?m.abilities['0']:set.ability)),item=dex.items.get(ctx.item??set.item),
 orig=dex.abilities.get(set.ability),origItem=dex.items.get(set.item),move=dex.moves.get(ctx.move),n=dex.natures.get(set.nature);
 if(!m.exists||!a.exists||!move.exists||!n.exists||!Number.isInteger(point)||point<0||point>32||!Number.isInteger(ctx.boost)||Math.abs(ctx.boost)>6)return null;
 // Fractional priority is assigned on choice resolution, before Mega and
 // between-action item consumption. Both original and current hooks matter.
 if([a,orig].some(x=>frac.has(x.id)||x.onFractionalPriority)||[item,origItem].some(x=>fracItem.has(x.id)||x.onFractionalPriority))return null;
 if(a.onModifySpe&&!legalSpeAbilities.has(a.id)||a.condition?.onModifySpe&&!legalSpeAbilities.has(a.id)||a.onModifyBoost)return null;
 if(item.onModifySpe&&!noSpeed.has(item.id))return null;
 if(ctx.volatiles.some(v=>['protosynthesis','quarkdrive','slowstart','powertrick','dynamax'].includes(v)))return null;
 if(ctx.fieldAmbiguous||ctx.suppressed||ctx.replaced||ctx.typeAmbiguous)return null;
 const ignored=ctx.magicroom||ctx.embargo||a.id==='klutz'&&!item.ignoreKlutz,held=ignored?'':item.id;
 if(a.id==='unburden'&&ctx.item===''&&!ctx.lost)return null; // consumption state unresolved, not an asserted no boost
 let ground=ctx.gravity||ctx.volatiles.some(v=>['ingrain','smackdown'].includes(v))||held==='ironball';
 if(!ground)ground=!m.types.includes('Flying')&&!['levitate','eelevate'].includes(a.id)&&held!=='airballoon'&&!ctx.volatiles.some(v=>['magnetrise','telekinesis'].includes(v));
 // Native move and ability ModifyPriority hooks are invoked on minimal
 // contexts containing exactly the fields used by the audited hooks. No
 // FractionalPriority (which triggers RNG/queue mutation) gets executed.
 let p=move.priority;
 if(move.onModifyPriority){
  if(move.id!=='grassyglide')return null;
  p=move.onModifyPriority.call({field:{isTerrain:t=>ctx.terrain===t}},p,{isGrounded:()=>ground},null,move)??p;
 }
 const priorities=[];
 if(a.onModifyPriority){
  if(!['prankster','triage','galewings'].includes(a.id))return null;
  // Rounded public 100/100 is NOT proof of exact full HP. Keep both Gale
  // Wings alternatives, preventing false elimination at a boundary.
  const full=a.id==='galewings'&&ctx.hp===1?[true,false]:[false];
  for(const f of full){const clone={...move,flags:{...move.flags}};priorities.push(a.onModifyPriority.call({},p,{hp:f?100:99,maxhp:100},null,clone)??p);}
 }else priorities.push(p);
 const stat=speedBoost(Math.floor((m.baseStats.spe+20+point)*(n.plus==='spe'?1.1:n.minus==='spe'?.9:1)+1e-8),ctx.boost);
 const mods=[];
 // Exact native fixed-point combine for audited hooks, not arbitrary
 // multiplicative approximations. These constants use power-of-two factors.
 let constant=4096;const chain=v=>{constant=(constant*Math.floor(v*4096)+2048)>>12;};
 if(held==='choicescarf')chain(1.5);
 if(['ironball','machobrace','poweranklet','powerband','powerbelt','powerbracer','powerlens','powerweight'].includes(held))chain(.5);
 if(ctx.tailwind)chain(2);
 if(ctx.swamp)chain(.25);
 if(a.id==='quickfeet'&&ctx.status)chain(1.5);
 if(a.id==='unburden'&&ctx.item===''&&ctx.lost)chain(2);
 if(a.id==='surgesurfer'&&ctx.terrain==='electricterrain')chain(2);
 const weatherList=ctx.weatherUncertain?[ctx.weather,'']: [ctx.weather];
 for(let weather of new Set(weatherList)){
  if(held==='utilityumbrella'&&['sunnyday','desolateland','raindance','primordialsea'].includes(weather)&&['chlorophyll','swiftswim'].includes(a.id))weather='';
  const amp=(a.id==='chlorophyll'&&['sunnyday','desolateland'].includes(weather))||(a.id==='swiftswim'&&['raindance','primordialsea'].includes(weather))||(a.id==='sandrush'&&weather==='sandstorm')||(a.id==='slushrush'&&['hail','snowscape','snow'].includes(weather));
  let val=Math.floor((stat*constant*(amp?2:1)+2047)/4096);
  if(ctx.status==='par'&&a.id!=='quickfeet')val=Math.floor(val/2);
  mods.push(Math.min(10000,val));
 }
 return [...new Set(priorities)].flatMap(priority=>[...new Set(mods)].map(speed=>({priority,speed})));
}
function observationContext(dex,view,lines,slot,seat,own){
 const q=view.slots[slot];if(!q?.active||q.fainted||q.replaced||q.suppressed)return null;
 const side=slot.startsWith('p'+(seat+1))?'own':'opponent';
 const effects=view.field,sc=view.sides[side],wind=!!sc?.tailwind;
 const active=Object.values(view.slots).filter(r=>r?.active&&!r.fainted);
 const gas=active.some(r=>r.gas||r.ability==='neutralizinggas'||!r.ability&&Object.values(dex.species.get(r.species).abilities).some(x=>ID(x)==='neutralizinggas'));
 if(gas||Object.values(view.pairs).some(p=>p.partner===q))return null;
 let weatherUncertain=active.some(r=>r.ability?dex.abilities.get(r.ability).suppressWeather:Object.values(dex.species.get(r.species).abilities).some(x=>dex.abilities.get(x).suppressWeather));
 const weather=effects.weather?.id??'',terrain=effects.terrain?.id??'';
 // Grass Pledge swamp is a side-only effect the baseline reducer doesn't
 // expose. Public side start/end order is authoritative; don't invent duration.
 let swamp=false;const actorSide=slot.slice(0,2);
 for(const l of lines){const [,k,wh,what]=l.split('|');if(wh?.startsWith(actorSide)&&ID(what?.replace(/^move: /,''))==='grasspledge'&&['-sidestart','-sideend'].includes(k))swamp=k==='-sidestart';}
 const volatiles=Object.keys(q.volatiles||{});
 return {form:q.species,item:q.item,ability:q.ability,boost:q.boosts?.spe??0,status:q.status,tailwind:wind,hp:q.hp,weather,weatherUncertain,terrain,swamp,magicroom:!!effects.magicroom,gravity:!!effects.gravity,embargo:!!q.embargo,suppressed:!!q.suppressed,replaced:!!q.replaced,lost:q.lost,volatiles,
  typeAmbiguous:lines.some(l=>/\|-(?:start|singleturn)\|.*\|(?:typechange|typeadd|Roost)\b/i.test(l)),fieldAmbiguous:view.issues.length>0};
}
function extract({dex,publicLines,seat,ownRegistration}){
 const old=base.observations({dex,publicLines,seat,ownRegistration});
 const diagnostics={},orders=[];
 if(old.bad){count(diagnostics,'ambiguousPreviewOrIdentity');return {orders,diagnostics};}
 const own='p'+(seat+1),foe='p'+(2-seat);
 let turn=-1,turnStart=0,actions=[],historyUnsafe=false;
 // A mutation after the pair is NOT evidence that the historical pair was
 // ambiguous. Only inspect prefixes up to that pair; copy/identity/attribute
 // changes already enacted make negative inference unsafe until independently
 // restored. First two action restriction removed only with a pending actor proof.
 const inspect=(a,b)=>{
  if(a.slot.slice(0,2)===b.slot.slice(0,2)){count(diagnostics,'sameSide');return;}
  if(actions.slice(0,-2).some(x=>x.slot===b.slot||x.slot===a.slot)){count(diagnostics,'alreadyActedOrSlotReused');return;}
  const prior=publicLines.slice(0,a.i),between=publicLines.slice(a.i+1,b.i),sinceTurn=publicLines.slice(turnStart,b.i);
  if(historyUnsafe||prior.some(l=>/\|(?:replace|swap|-transform)\||\|-(?:activate|ability)\|.*\|(?:ability: )?(?:Trace|Skill Swap|Wandering Spirit|Mummy|Lingering Aroma|Receiver|Power of Alchemy|Neutralizing Gas)(?:\||$)/i.test(l))){count(diagnostics,'historicalMutationOrIdentity');return;}
  if(sinceTurn.some(l=>{
   const [,k,who,w]=l.split('|'),m=ID(w);
   return k==='move'&&(l.includes('|[from]')||shift.has(m)||copy.has(m)||mutations.has(m)||typeChanges.has(m)) || k==='-activate'&&/Dancer|Quash|After You|Instruct|Round|Pledge|Quick Claw|Quick Draw|Custap Berry|Mycelium Might|Stall/i.test(w??'');
  })||shift.has(b.move)||copy.has(b.move)||mutations.has(b.move)||typeChanges.has(b.move)){count(diagnostics,'queueShiftOrUnverifiedMove');return;}
  // No actor slot can be replaced between pair. A KO on a third mon or a
  // non-Speed stage change is irrelevant; even a Speed change caused by A
  // does not retroactively reorder A. Snapshot before A, not before B.
  if(between.some(l=>/^\|(?:switch|drag|replace|swap|cant|detailschange|-formechange|-mega|-transform)\|/.test(l))){count(diagnostics,'betweenIdentityOrQueue');return;}
  // Earlier action may trigger an unlisted order-changing hook; keep a narrow
  // whitelist of known native effect messages. Speed/priority-relevant
  // changes explicitly logged AFTER selection are evaluated only at later
  // snapshots. No source-effect moves/forced actions in this pair.
  const safe=/^\|(?:-damage|-heal|-sethp|-supereffective|-resisted|-crit|-hitcount|-immune|-fail|-miss|-notarget|-anim|-mustrecharge|faint|-status|-curestatus|-boost|-unboost|-setboost|-clearboost|-clearallboost|-clearpositiveboost|-clearnegativeboost|-item|-enditem|-start|-end|-sidestart|-sideend|-fieldstart|-fieldend|-weather|-ability|-activate|-singleturn|-singlemove|-center|-hint|-block|-prepare)\|/;
  if(between.some(l=>!safe.test(l))){count(diagnostics,'unknownBetweenEvent');return;}
  const norm=normalize(prior),view=reduce(dex,norm.lines,seat,ownRegistration);
  if(norm.issues.length||view.issues.length||!turn){count(diagnostics,'unverifiedSnapshot');return;}
  const first=a.slot.startsWith(foe)?a:b,other=first===a?b:a;
  const fc=observationContext(dex,view,prior,first.slot,seat,ownRegistration),oc=observationContext(dex,view,prior,other.slot,seat,ownRegistration);
  if(!fc||!oc){count(diagnostics,'actorUnavailableOrSuppression');return;}
  fc.move=first.move;oc.move=other.move;
  if(!fc.item&&fc.item!==null&&!fc.lost||!oc.item&&oc.item!==null&&!oc.lost){count(diagnostics,'itemLossUnverified');return;}
  const ourSet=ownRegistration.find(s=>fam(dex,s.species)===fam(dex,oc.form));
  if(!ourSet?.evs){count(diagnostics,'ownRegistrationMissing');return;}
  const ownOptions=options(dex,oc,ourSet,ourSet.evs.spe??0);
  if(!ownOptions?.length){count(diagnostics,'unsupportedOwnPrioritySpeed');return;}
  orders.push({family:fam(dex,fc.form),move:first.move,context:fc,ownOptions,foeFirst:first===a,trickRoom:!!view.field.trickroom,turn,slots:[a.slot,b.slot],actorMoves:[a.move,b.move],line:[a.i,b.i]});
  count(diagnostics,'candidatePair');
 };
 for(let i=0;i<publicLines.length;i++){
  const line=publicLines[i],[,k,who,w]=line.split('|');
  if(k==='turn'){turn=Number(who);turnStart=i;actions=[];continue;}
  if(k==='upkeep')actions=[];
  if(k==='move'&&!line.includes('|[from]')&&turn>0){
   const slot=/^(p[12][ab]):/.exec(who)?.[1],m=ID(w);if(!slot)continue;
   actions.push({slot,move:m,i});
   if(actions.length>=2)inspect(actions.at(-2),actions.at(-1));
   if(mutations.has(m)||copy.has(m)||typeChanges.has(m))historyUnsafe=true;
  }
  // Current evolution is okay. Borrowed items/abilities and transform without
  // corroborated original registration are not used to remove hidden sets.
  if(k==='-transform'||k==='replace'||k==='swap')historyUnsafe=true;
 }
 return {orders,diagnostics};
}
function points(dex,set,orders,initial){
 let kept=[...initial],certified=0,unsupported=0,differentBracket=0;
 for(const o of orders){
  if(o.family!==set.family||!set.moves.map(ID).includes(o.move))continue;
  let anySame=false,anyUnverified=false;
  kept=kept.filter(point=>{
   const opts=options(dex,o.context,set,point);
   if(!opts?.length){anyUnverified=true;return true;}
   // If hidden priority alternatives differ in ANY possible world, don't
   // assert ordinary Speed ordering. Equal priority yields tie-safe non-strict
   // inequality; Trick Room reverses it in this actual pre-selection state.
   if(opts.some(x=>o.ownOptions.some(y=>x.priority!==y.priority))){differentBracket++;return true;}
   anySame=true;
   const higher=o.foeFirst!==o.trickRoom;
   return opts.some(x=>o.ownOptions.some(y=>higher?x.speed>=y.speed:x.speed<=y.speed));
  });
  if(anySame)certified++;if(anyUnverified)unsupported++;
 }
 return {points:kept,certified,unsupported,differentBracket};
}
module.exports={extract,options,points};
