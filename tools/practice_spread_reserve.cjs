'use strict';
// Optional offline incumbent for a *narrow* emergency: a credibly carried,
// current-HP-scaled spread attack. No opposing Side, damaged journal, RNG,
// network, native transition or cross-turn mutable choice can enter this API.
const {performance}=require('node:perf_hooks');
const {readFileSync}=require('node:fs'),{gunzipSync}=require('node:zlib');
const {normalize,reduce}=require('./recovery_projection.cjs');
const sheet=JSON.parse(gunzipSync(readFileSync(require.resolve('../src/python/kirlia/resources/md-field.json.gz'))));
const healthMoves=new Set(['dragonenergy','waterspout','eruption']);
const guard=new Set(['protect','detect','spikyshield','banefulbunker','kingsshield','obstruct','silktrap','burningbulwark']);
const id=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const stage=n=>n>0?(2+n)/2:2/(2-(n||0));
const clamp=(x,l=0,h=1)=>Math.min(h,Math.max(l,x));
// Coverage is a marginal sheet frequency, NOT the probability of the next move.
const prior=new Map();
for(const [sp,rows] of Object.entries(sheet.sheets)){
 const total=rows.reduce((n,row)=>n+row[2],0),seen=new Map();
 for(const [sig,,count] of rows)for(const m of sig.slice(3))if(healthMoves.has(m))seen.set(m,(seen.get(m)||0)+count);
 prior.set(sp,[...seen].filter(([,v])=>v>=3&&v/total>=.7).map(([m])=>m));
}
function itemActive(r){return r.item_active!==false&&r.item!==''&&!r.embargo&&!r.volatiles?.embargo;}
function singleAbility(dex,sp,r){
 if(r.suppressed)return '';if(r.ability)return id(r.ability);
 const a=Object.values(dex.species.get(sp).abilities||{}).map(id);
 return new Set(a).size===1?a[0]:'';
}
function speedFactor(x,conditions,field){
 const weather=field.weather?.id,terrain=field.terrain?.id;
 const activeItem=!field.magicroom&&itemActive(x);
 let f=(conditions.tailwind?2:1)*stage(x.boosts?.spe)*(x.status==='par'&&x.ability!=='quickfeet'?.5:1);
 if(activeItem&&x.item==='choicescarf')f*=1.5;
 if(x.ability==='swiftswim'&&weather==='raindance'||x.ability==='chlorophyll'&&weather==='sunnyday'||
    x.ability==='sandrush'&&weather==='sandstorm'||x.ability==='slushrush'&&weather==='snow'||
    x.ability==='surgesurfer'&&terrain==='electricterrain'||x.ability==='unburden'&&x.volatiles?.unburden)f*=2;
 return f;
}
// Fraction of a bracket, deliberately NOT a calibrated probability. An exact
// speed tie never silently becomes "we go first".
function before(a,b,trick=false){
 const [lo,hi]=b;let first=lo===hi?(a===lo?.5:Number(a>lo)):clamp((a-lo)/(hi-lo));
 return trick?1-first:first;
}
function estimate(dex,type,power,user,defender,stat,spread,field){
 let mult=dex.getImmunity(type,defender.types)?2**dex.getEffectiveness(type,defender.types):0;
 if(type==='Fire'&&['flashfire','wellbakedbody'].includes(defender.ability)||
   type==='Water'&&['waterabsorb','stormdrain','dryskin'].includes(defender.ability)||
   type==='Ground'&&defender.ability==='levitate'||type==='Electric'&&['lightningrod','voltabsorb','motordrive'].includes(defender.ability))return 0;
 if(user.ability==='dragonsmaw'&&type==='Dragon')mult*=1.5;
 if(user.types.includes(type))mult*=1.5;
 if(field.weather?.id==='raindance')mult*=type==='Water'?1.5:type==='Fire'?.5:1;
 if(field.weather?.id==='sunnyday')mult*=type==='Fire'?1.5:type==='Water'?.5:1;
 // Mid-roll estimate only; no actual hidden stats. This is not a damage calc.
 const physical=stat==='atk';
 return (.44*power*user[stat]/defender[physical?'def':'spd']+2)*.925*(spread?.75:1)*mult/defender.maxhp;
}
function foeView(dex,r,side,field){
 const sp=dex.species.get(r.species),bs=sp.baseStats,ability=singleAbility(dex,sp.id,r);
 const v={...r,ability,types:sp.types,maxhp:bs.hp+91};
 for(const k of ['atk','spa','def','spd'])v[k]=(bs[k]+36)*stage(r.boosts?.[k]);
 const sf=speedFactor(v,side,field);
 v.range=[Math.floor(Math.floor(.9*(bs.spe+20))*sf),Math.floor(Math.floor(1.1*(bs.spe+52))*sf)];
 const candidates=new Set([...(prior.get(id(sp.baseSpecies))||[]),...r.moves.filter(m=>healthMoves.has(m))]);
 v.bursts=[...candidates].filter(m=>r.moves.includes(m)||r.moves.length<4).map(m=>dex.moves.get(m));return v;
}
function ownView(dex,mon,conditions,field,mega=false){
 let sp=mon.species,ability=mon.ability,stats=mon.storedStats,types=mon.addedType?[...mon.types,mon.addedType]:mon.types;
 // Read own types directly. getTypes()/getStat() dispatch simulator-wide
 // events, unnecessarily exposing an unrevealed opposing ability here.
 if(mega){
  const stone=dex.items.get(mon.item).megaStone?.[sp.name];if(!stone)return null;
  sp=dex.species.get(stone);ability=id(sp.abilities[0]);types=sp.types;
  const nature=dex.natures.get(mon.set.nature);
  stats=Object.fromEntries(['atk','spa','def','spd','spe'].map(k=>[k,Math.floor((sp.baseStats[k]+20+(mon.set.evs[k]||0))*(nature.plus===k?1.1:nature.minus===k?.9:1))]));
 }
 const m={hp:mon.hp/mon.maxhp,maxhp:mon.maxhp,types,ability,item:mon.item||'',status:mon.status,boosts:mon.boosts,volatiles:mon.volatiles};
 for(const k of ['atk','spa','def','spd'])m[k]=stats[k]*stage(mon.boosts[k]);
 m.speed=Math.floor(stats.spe*speedFactor(m,conditions,field));
 if(!field.magicroom&&itemActive(m)&&m.item==='assaultvest')m.spd*=1.5;
 return m;
}
function selectReserve({dex,side,legal,pub,lines,ownTeam,baseline,until,clock=()=>performance.now()}){
 const original={choice:baseline,changed:false,reason:'outside supported spread threat'};
 if(!legal.includes(baseline)||!legal.length||!Number.isFinite(until)||clock()>=until)return {...original,reason:'budget'};
 // In unfamiliar or ambiguous states keep the generic incumbent, never half a grid.
 if(side.requestState!=='move'||side.active.length!==2||side.active.some(m=>!m||m.fainted||m.transformed||m.volatiles?.commanding))return original;
 const foeID=side.id==='p1'?'p2':'p1';
 if(!['a','b'].some(k=>(prior.get(id(dex.species.get(pub.active[foeID+k]?.species||'').baseSpecies))||[]).length)
   &&!lines.some(l=>/^\|move\|/.test(l)&&healthMoves.has(id(l.split('|')[3]))))return original;
 const normalized=normalize(lines);if(normalized.issues.length)return original;
 const v=reduce(dex,normalized.lines,side.n,ownTeam);
 if(v.issues.length||Object.values(v.slots).some(r=>r?.gas||r?.suppressed||r?.replaced||r?.volatiles?.substitute)||v.field.magicroom||v.field.wonderroom||v.pairs[foeID]||v.pairs[side.id])return original;
 const foes=['a','b'].map(k=>{
  const sp=normalized.raw[foeID+k]?.species,r=v.records[foeID][sp];
  return r?.active&&!r.fainted?foeView(dex,r,v.sides.opponent,v.field):null;
 });
 const view=mon=>ownView(dex,mon,v.sides.own,v.field);
 const ours=side.active.map(view),room=!!v.field.trickroom;
 const credible=[];
 for(const [j,f] of foes.entries())if(f)for(const m of f.bursts){
  const dmg=d=>estimate(dex,m.type,m.basePower*f.hp,f,d,'spa',true,v.field)*(v.sides.own.lightscreen||v.sides.own.auroraveil?2/3:1);
  if(ours.some(d=>dmg(d)>=d.hp&&before(d.speed,f.range,room)<.25))credible.push({j,m,dmg});
 }
 if(credible.length!==1)return original;
 const {j,m,dmg}=credible[0],foe=foes[j],cache=new Map();
 const acc=m=>m.accuracy===true?1:(m.accuracy||100)/100;
 const monIdx=new Map(side.pokemon.map((m,i)=>[m,i]));
 const views=new Map(ours.map((m,i)=>[monIdx.get(side.active[i]),m]));
 const switchView=idx=>{if(!views.has(idx))views.set(idx,view(side.pokemon[idx]));return views.get(idx);};
 function part(slot,token){
  const tag=slot+':'+token;if(cache.has(tag))return cache.get(tag);
  const [kind,n,...args]=token.split(' '),mon=side.active[slot];
  let d=ours[slot],progress=0,early=0,interrupt=0,chip=0,block=0,wide=false;
  if(kind==='switch'){d=switchView(+n-1);progress=-.12;}
  else if(kind==='move'){
   if(args.some(x=>x.startsWith('mega')))d=ownView(dex,mon,v.sides.own,v.field,true)||d;
   const mv=dex.moves.get(side.activeRequest.active[slot].moves[+n-1].id);
   const loc=+(args.find(x=>/^-?[12]$/.test(x))||0);
   const targets=(loc>0?[foes[loc-1]]:loc===0&&['allAdjacent','allAdjacentFoes','randomNormal'].includes(mv.target)?foes:[]).filter(Boolean);
   const grounded=!d.types.includes('Flying')&&d.ability!=='levitate'&&!mon.volatiles.magnetrise;
   const pri=mv.priority+(mv.id==='grassyglide'&&v.field.terrain?.id==='grassyterrain'&&grounded?1:0);
   early=pri!==m.priority?Number(pri>m.priority):before(d.speed,foe.range,room);
   if(guard.has(mv.id)||mv.id==='wideguard'){
    wide=mv.id==='wideguard';const r=v.records[side.id][mon.species.id];
    block=wide||r?.guardTurn!==v.turn-1?1:1/3**Math.min(6,r.guardChain||1);
    progress=-.09;
   }else if(mv.category!=='Status'){
    const type=mv.flags.sound&&d.ability==='liquidvoice'?'Water':d.ability==='aerilate'&&mv.type==='Normal'?'Flying':mv.type;
    const power=mv.basePower*(d.ability==='aerilate'&&mv.type==='Normal'?1.2:1)*(healthMoves.has(mv.id)?d.hp:1);
    for(const t of targets){
     const blocked=pri>0&&(foes.some(z=>z&&['armortail','dazzling','queenlymajesty'].includes(z.ability))||
      v.field.terrain?.id==='psychicterrain'&&!t.types.includes('Flying')&&t.ability!=='levitate');
     if(blocked||['fakeout','firstimpression'].includes(mv.id)&&mon.activeMoveActions>0)continue;
     const raw=estimate(dex,type,power,d,t,mv.category==='Physical'?'atk':'spa',targets.length>1,v.field);
     const hit=Math.min(t.hp,raw)*acc(mv);
     progress+=hit+(raw>=t.hp?.75*acc(mv):0);
     if(t===foe){
      // Fresh Fake Out buys both allies a move only if it can actually flinch.
      if(mv.id==='fakeout'&&raw>0&&!['innerfocus','shielddust'].includes(t.ability)&&t.item!=='covertcloak')interrupt=Math.max(interrupt,.85*early);
      chip=Math.min(1,hit/foe.hp)*early;
     }
    }
   }
  }
  // Switching cures the predicted burst only if the recipient isn't a new
  // easy KO into ordinary coverage. Use public reveals and plausible STAB
  // of either active opponent, never its actual hidden moves.
  let exposure=0;
  if(kind==='switch')for(const enemy of foes.filter(Boolean)){
   for(const type of enemy.types){
    for(const stat of ['atk','spa'])exposure=Math.max(exposure,estimate(dex,type,80,enemy,d,stat,false,v.field)/d.hp);
   }
   for(const known of enemy.moves){
    const mv=dex.moves.get(known);
    if(healthMoves.has(mv.id)||mv.category==='Status'||!mv.basePower)continue;
    exposure=Math.max(exposure,estimate(dex,mv.type,mv.basePower,enemy,d,mv.category==='Physical'?'atk':'spa',
      ['allAdjacent','allAdjacentFoes'].includes(mv.target),v.field)/d.hp);
   }
  }
  const out={d,kind,progress,early,interrupt,chip,block,wide,exposure,token};cache.set(tag,out);return out;
 }
 function score(c){
  const parts=c.split(',').map((token,k)=>part(k,token.trim()));
  const stop=Math.max(...parts.map(x=>x.interrupt)),chip=clamp(parts.reduce((n,x)=>n+x.chip,0));
  const reduction=(1-stop)*(1-chip),wide=parts.some(p=>p.wide);
  const burden=[];let value=0;for(const p of parts){
   const taken=dmg(p.d)*reduction*(wide?0:1-p.block);
   // Do not certify survival from guessed offensive damage/retargeting. A
   // true switch resistance, guard, or timely flinch must carry the saving.
   burden.push(clamp((dmg(p.d)/p.d.hp-.80)/.25)*(wide?0:1-p.block)*(1-stop));
   // Charge incoming damage to the SWITCH RECIPIENT, and do not credit
   // normal-priority damage as if a knocked-out attacker got to act.
   const loss=clamp((taken/p.d.hp-.78)/.32);
   value+=p.progress*(p.progress>0?1-loss*(1-p.early):1)-Math.min(p.d.hp,taken)-.68*loss;
  }
  return {value,parts,burden};
 }
 const anchor=score(baseline);let best=baseline,top=anchor.value;
 for(const cmd of legal){
  if(clock()>=until)return {...original,reason:'budget'};
  if(cmd===baseline)continue;
  const alt=score(cmd),saved=anchor.parts.map((p,i)=>anchor.burden[i]>=.7&&alt.burden[i]+.25<=anchor.burden[i]&&
    p.kind==='move'&&p.early<=.25&&p.block===0);
  if(!saved.some(Boolean))continue; // No reranking attacks solely for a guessed burst.
  // Rescue an otherwise unproductive pair, not a board where the apparent
  // sacrifice buys the other slot a damaging attack. That trade depends on
  // opposing coverage/endgame value this cheap emergency screen cannot prove.
  if(anchor.parts.some((p,i)=>!saved[i]&&p.progress*(1-anchor.burden[i]*(1-p.early))>=.2))continue;
  if(alt.parts.some((p,i)=>p.exposure>=.85&&p.kind==='switch'&&p.token!==anchor.parts[i].token||
     alt.burden[i]>=.7&&alt.burden[i]>anchor.burden[i]+.25))continue;
  if(alt.parts.some((p,i)=>!saved[i]&&p.token!==anchor.parts[i].token&&anchor.parts[i].kind!=='switch'&&!p.interrupt&&!p.wide))continue;
  if(alt.value>top+1e-8){best=cmd;top=alt.value;}
 }
 if(clock()>=until)return {...original,reason:'budget'};
 return {choice:top>anchor.value+.20?best:baseline,changed:top>anchor.value+.20,reason:'compared current-HP spread threat',threat:m.id,source:foe.moves.includes(m.id)?'witnessed':'public-sheet prior',rows:legal.length};
}
module.exports={selectReserve,before};
