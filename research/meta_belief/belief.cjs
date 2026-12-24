'use strict';
// Local offline research only. No true opponent team, simulator-in-progress,
// private channels, requests, or chosen commands cross this API.
const {normalize,reduce}=require('../../tools/recovery_projection.cjs');
const {board}=require('../../tools/offline_arena.cjs');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const family=(dex,s)=>id(dex.species.get(s).baseSpecies);
const refKey=r=>r.family+'/'+r.index;
const rosterKey=sets=>sets.map(refKey).sort().join('|');
const visibleKey=(dex,sets)=>sets.map(x=>family(dex,x)).sort().join('|');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function decode(prior,r) {
 const s=prior.species?.[r.family]?.sets?.[r.index];
 if(!s)throw Error('Registration ref did not resolve');
 return {...s,key:refKey(r),family:r.family};
}
function compile(dex,prior,teams) {
 const bySix=new Map(),byFamily=new Map(),events=new Map();
 for(const r of teams) events.set(r.event,(events.get(r.event)||0)+1);
 for(const r of teams){
  const sets=r.sets.map(s=>decode(prior,s)),key=visibleKey(dex,sets.map(s=>s.species));
  // one aggregate event vote split equally over retained registrations
  const row={...r,sets,key:rosterKey(r.sets),weight:1/events.get(r.event)};
  const list=bySix.get(key)||[];list.push(row);bySix.set(key,list);
  for(const s of sets){
   if(!byFamily.has(s.family))byFamily.set(s.family,new Map());
   const familySets=byFamily.get(s.family),a=familySets.get(s.key)||{...s,weight:0,frequency:0};
   a.weight+=row.weight;a.frequency++;familySets.set(s.key,a);
  }
 }
 return {bySix,byFamily};
}
// Calibrate support (not action predictions) on whole held-out events. A prior
// never uses top-level aggregates after splitting. Macro event weighting avoids
// treating heavily repeated teams as independent calibration trials.
function calibrate(model,calTeams,dex,prior){
 const grouped=new Map();
 for(const r of calTeams){
  const s=r.sets.map(x=>decode(prior,x)),six=visibleKey(dex,s.map(x=>x.species));
  const c=grouped.get(r.event)||{team:0,nt:0,member:0,nm:0};
  c.nt++;c.nm+=6;
  c.team+=Number((model.bySix.get(six)||[]).some(x=>x.key===rosterKey(r.sets)));
  c.member+=s.filter(x=>model.byFamily.get(x.family)?.has(x.key)).length;
  grouped.set(r.event,c);
 }
 const events=[...grouped.values()],score=k=>(1+events.reduce((s,o)=>s+o[k]/o[k==='team'?'nt':'nm'],0))/(2+events.length);
 return {wholeUnknown:clamp(1-score('team'),0.10,0.99),memberUnknown:clamp(1-score('member'),0.10,0.99),events:[...grouped]};
}
// Preserve known original reveals, not currently equipped or copied attributes.
// On ambiguous identifications withhold all negative inference; after any
// transfer/copy event stop inferring that attribute from later generic messages.
function observations({dex,publicLines,seat,ownRegistration}){
 if(![0,1].includes(seat)||!Array.isArray(publicLines)||publicLines.some(s=>typeof s!=='string'||/^\|(split|request|sideupdate|updatepoke|choice)\|/.test(s)))throw Error('Spectator-only prefix required');
 if(!Array.isArray(ownRegistration)||ownRegistration.length!==6)throw Error('Own six required');
 const side='p'+(2-seat),own='p'+(1+seat),pub=board(publicLines);
 const six=pub.six[side].map(id),keys=six.map(s=>family(dex,s)),visible=new Map(),slotMap={};
 let bad=six.length!==6||new Set(keys).size!==6||keys.some(x=>!x),copy=false,itemChanged=false,abilityChanged=false;
 for(let n=0;n<keys.length;n++)visible.set(keys[n],{species:six[n],forms:new Set(),moves:new Set(),items:new Set(),abilities:new Set()});
 const turns=[];let iTurn=-1,moves=[];
 const badMoves=new Set(['transform','mimic','sketch']);
 const itemMoves=new Set(['trick','switcheroo','thief','covet','bestow','corrosivegas','recycle']);
 const abilityMoves=new Set(['skillswap','entrainment','roleplay','simplebeam','worryseed','gastroacid','doodle']);
 for(const [i,line] of publicLines.entries()){
  const [,k,who,what,extra]=line.split('|'),sl=/^(p[12][ab]):/.exec(who)?.[1],r=slotMap[sl];
  if(k==='turn'){if(iTurn!==-1)turns.push({start:iTurn,moves});iTurn=i;moves=[];}
  if(k==='swap'||k==='replace')bad=true; // Illusion or dynamic positions: no exclusion
  if(k==='-transform')copy=true;
  if(k==='move'&&!line.includes('|[from]')){
   const m=id(what);
   if(badMoves.has(m))copy=true;
   if(itemMoves.has(m))itemChanged=true;
   if(abilityMoves.has(m))abilityChanged=true;
   if(iTurn!==-1&&sl)moves.push({i,sl,move:m});
   if(r&&!copy)r.moves.add(m);
  }
  if(k==='-activate'&&/trace|pickpocket|magician| receiver| power of alchemy|wandering spirit|lingering aroma|mummy/i.test(what??'')){abilityChanged=true;itemChanged=true;}
  if(!sl?.startsWith(side))continue;
  if(['switch','drag'].includes(k)){
   const s=id(what?.split(',')[0]),f=family(dex,s);
   slotMap[sl]=visible.get(f);
   if(!slotMap[sl])bad=true;
  }
  if(!r)continue;
  if(['detailschange','-formechange'].includes(k)){
   const s=dex.species.get(what?.split(',')[0]);
   if(s.isMega)r.forms.add(s.id);
  }
  if(k==='-mega'&&!itemChanged&&dex.items.get(extra).exists)r.items.add(id(extra));
  if((k==='-item'||k==='-enditem')&&!itemChanged&&dex.items.get(what).exists){
   if(k==='-item'&&line.includes('|[from]')&&!/\[from\] ability: (?:Frisk|Anticipation)/i.test(line))itemChanged=true;
   else r.items.add(id(what));
  }
  if(k==='-ability'&&!copy&&!abilityChanged&&!line.includes('|[from]')){
   const a=id(what);
   if(!r.forms.size&&Object.values(dex.species.get(r.species).abilities).some(x=>id(x)===a))r.abilities.add(a);
  }
 }
 if(iTurn!==-1)turns.push({start:iTurn,moves});
 if([...visible.values()].some(r=>r.items.size>1||r.abilities.size>1||r.forms.size>1))bad=true;
 const orders=[];let skipped=0;
 // Use only the FIRST two natural actions of a turn. No intervening state
 // changes, switch, forced move, action-denial, priority exceptions, or ambiguous
 // identities. Prior moves never condition on a later/current action.
 if(!bad&&!copy&&!itemChanged&&!abilityChanged&&!publicLines.some(s=>/\|(\-transform|swap|replace)\||\|.*(swamp|neutralizing gas|quick claw|custap berry|quick draw|quash|after you|dancer)\|/i.test(s))){
  const harmless=/^\|(?:-damage|-supereffective|-resisted|-crit|-hitcount|-immune|-fail|-miss|-notarget|-anim|-mustrecharge)\|/;
  for(const t of turns){
   if(t.moves.length<2)continue;
   const [a,b]=t.moves;
   if(a.sl.slice(0,2)===b.sl.slice(0,2)||publicLines.slice(a.i+1,b.i).some(l=>!harmless.test(l))){skipped++;continue;}
   const ordinary=m=>{const v=dex.moves.get(m);return v.exists&&v.category!=='Status'&&v.priority===0&&v.type!=='Flying'&&!v.flags?.heal&&m!=='grassyglide';};
   if(!ordinary(a.move)||!ordinary(b.move)){skipped++;continue;}
   // Do not require a Turn to have ended: only two already-observed actions.
   const norm=normalize(publicLines.slice(0,a.i)),view=reduce(dex,norm.lines,seat,ownRegistration);
   if(norm.issues.length||view.issues.length||view.field.weather||view.field.magicroom||view.field.terrain||Object.keys(view.field).some(k=>k!=='trickroom')||Object.values(view.pairs).length){skipped++;continue;}
   const context=(x,sideKey)=>{
    const q=view.slots[x.sl];return q?.active&&!q.replaced&&!q.suppressed&&!q.embargo&&!q.fainted&&q.item!==''&&q.species&&{form:q.species,item:q.item,ability:q.ability,boost:q.boosts?.spe??0,status:q.status,tailwind:!!view.sides[sideKey]?.tailwind};
   };
   const foe=a.sl.startsWith(side)?a:b,ours=foe===a?b:a,fc=context(foe,'opponent'),oc=context(ours,'own');
   if(!fc||!oc){skipped++;continue;}
   const o=ownRegistration.find(s=>family(dex,s.species)===family(dex,oc.form));
   if(!o||!o.evs||!Number.isInteger(o.evs.spe??0)){skipped++;continue;}
   const sp=effectiveSpeed(dex,oc,o,o.evs.spe??0);
   if(!sp){skipped++;continue;}
   orders.push({family:family(dex,fc.form),move:foe.move,context:fc,ownRange:sp,foeFirst:foe===a,trickRoom:!!view.field.trickroom,turn:Number(publicLines[t.start].split('|')[2])});
  }
 }
 const facts=Object.fromEntries([...visible].map(([k,r])=>[k,Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v instanceof Set?[...v]:v]))]));
 return {six,keys,bad,orders,skipped,facts};
}
// M-D Champions fixed-level native stat formula (verified against the pinned
// simulator in tests). Modifiers limited to audited subset. Return NULL, not
// invented speed, when priority/Speed effects are not certifiable.
function effectiveSpeed(dex,ctx,s,point){
 const m=dex.species.get(ctx.form),a=dex.abilities.get(ctx.ability??(m.isMega?m.abilities['0']:s.ability)),item=dex.items.get(ctx.item??s.item);
 if(!m.exists||!a.exists||!s.nature||!Number.isInteger(point)||point<0||point>32||!Number.isInteger(ctx.boost)||Math.abs(ctx.boost)>6)return null;
 if(['quickdraw','stall','myceliummight','dancer','triage','galewings'].includes(a.id)||['quickclaw','custapberry','laggingtail','fullincense'].includes(item.id)||a.onFractionalPriority||item.onFractionalPriority)return null;
 if(a.onModifySpe&&!['unburden','swiftswim','chlorophyll','sandrush','slushrush','surgesurfer','quickfeet'].includes(a.id))return null;
 if(item.onModifySpe&&!['choicescarf','ironball','machobrace','poweranklet','powerband','powerbelt','powerbracer','powerlens','powerweight'].includes(item.id))return null;
 const n=dex.natures.get(s.nature);if(!n.exists)return null;
 let raw=m.baseStats.spe+20+point;
 raw=Math.floor(raw*(n.plus==='spe'?1.1:n.minus==='spe'?0.9:1)+1e-8);
 raw=Math.floor(raw*(ctx.boost>=0?(2+ctx.boost)/2:2/(2-ctx.boost)));
 let mul=1;
 if(a.id!=='klutz'){
  if(item.id==='choicescarf')mul*=1.5;
  else if(['ironball','machobrace','poweranklet','powerband','powerbelt','powerbracer','powerlens','powerweight'].includes(item.id))mul*=0.5;
 }
 if(ctx.tailwind)mul*=2;
 if(a.id==='quickfeet'&&ctx.status)mul*=1.5;
 // Auto extractor never certifies order with weather/terrain or lost items.
 if(a.id==='unburden'&&ctx.item==='')return null;
 const val=raw*mul,lo=Math.floor(val),hi=Math.ceil(val);
 return ctx.status==='par'&&a.id!=='quickfeet'?[Math.floor(lo/2),Math.floor(hi/2)]:[lo,hi];
}
function matches(s,f){
 if(!f)return true;
 return id(s.species)===f.species && f.forms.every(x=>id(s.formOnMega)===x) && f.moves.every(x=>s.moves.map(id).includes(x)) && f.items.every(x=>id(s.item)===x) && f.abilities.every(x=>id(s.ability)===x);
}
function allowedPoints(dex,s,orders){
 let points=Number.isInteger(s.sp?.spe)?[s.sp.spe]:Array.from({length:33},(_,n)=>n);
 for(const o of orders.filter(o=>o.family===s.family)){
  // Native ordering ties remain possible in either direction. We retain each
  // SP candidate across ALL constraints instead of choosing an independent SP
  // in each turn. Missing native context cannot eliminate a hypothesis.
  if(!s.moves.map(id).includes(o.move))continue;
  points=points.filter(p=>{
   const range=effectiveSpeed(dex,o.context,s,p);
   if(!range)return true;
   const higher=o.foeFirst!==o.trickRoom;
   return higher?range[1]>=o.ownRange[0]:range[0]<=o.ownRange[1];
  });
 }
 return points;
}
function sum(xs){return xs.reduce((a,x)=>a+x.weight,0);}
function dist(before,after,u){
 const z=sum(before);if(!z||!after.length)return {unknown:1,entries:[]};
 const m=Math.min(1,sum(after)/z),unknown=u/(u+(1-u)*m),total=sum(after);
 const keyed=new Map();for(const x of after)keyed.set(x.key,(keyed.get(x.key)||0)+x.weight);
 return {unknown,entries:[...keyed].map(([key,weight])=>({key,p:(1-unknown)*weight/total})).sort((a,b)=>b.p-a.p||a.key.localeCompare(b.key))};
}
function forecast({dex,model,calibration,publicLines,seat,ownRegistration,mode='order'}){
 const o=observations({dex,publicLines,seat,ownRegistration});
 const wholeBefore=model.bySix.get(o.keys.slice().sort().join('|'))||[];
 const points=s=>!o.bad&&mode==='order'?allowedPoints(dex,s,o.orders):allowedPoints(dex,s,[]);
 const compatible=s=>mode==='frequency'||o.bad||matches(s,o.facts[s.family])&&points(s).length>0;
 const wholeAfter=wholeBefore.filter(r=>r.sets.every(compatible));
 const whole=dist(wholeBefore,wholeAfter,calibration.wholeUnknown);
 const member={};
 for(const f of o.keys){
  const all=[...(model.byFamily.get(f)?.values()||[])];
  const candidates=all.map(s=>mode==='frequency'?{...s,weight:s.frequency}:s);
  const after=candidates.filter(compatible);
  let chosen=dist(candidates,after,calibration.memberUnknown);
  // Hierarchical fallback, not a product of slot probabilities: use exact
  // roster candidates (if present) for half the model-known weight. Keep
  // calibrated member UNKNOWN mass rather than replacing it with copied teams.
  if(['team','order'].includes(mode)&&wholeAfter.length&&chosen.entries.length&&!o.bad){
   const total=sum(wholeAfter),ctx=new Map();
   for(const r of wholeAfter){const s=r.sets.find(x=>x.family===f);if(s)ctx.set(s.key,(ctx.get(s.key)||0)+r.weight/total);}
   for(const x of chosen.entries)x.p=0.5*x.p+0.5*(1-chosen.unknown)*(ctx.get(x.key)||0);
   chosen.entries.sort((a,b)=>b.p-a.p||a.key.localeCompare(b.key));
  }
  member[f]={...chosen,points:Object.fromEntries(after.map(s=>[s.key,points(s)]))};
 }
 return {whole,member,observed:o,wholeRegistrations:{before:wholeBefore.length,after:wholeAfter.length}};
}
module.exports={compile,calibrate,observations,effectiveSpeed,allowedPoints,forecast,decode,rosterKey,refKey,visibleKey};
