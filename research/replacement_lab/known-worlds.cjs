'use strict';
const {forecast,compile,calibrate,decode}=require('../meta_belief/belief.cjs');
const catalog=require('../meta_only/observed-sets.json');
const registrations=require('../meta_only/registration-teams.json').teams;
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const training=registrations.filter(r=>catalog.events[r.event].date<='2026-12-10');
const calibration=registrations.filter(r=>catalog.events[r.event].date>='2026-12-11'&&catalog.events[r.event].date<='2026-12-13');
const split={train:training.length,calibration:calibration.length};
let cached;
function data(dex){if(!cached){const model=compile(dex,catalog,training);cached={model,calibration:calibrate(model,calibration,dex,catalog)};}return cached;}
function family(dex,s){return id(dex.species.get(s).baseSpecies);}
function ref(key){const [family,index]=key.split('/');return {family,index:+index};}
function distinct(xs){return new Set(xs).size===xs.length;}
function ready(sample,unsupported) {
 if(!sample||unsupported)return false;const s=sample.scenario,l=sample.ledger;
 return l.turn>=3&&s.known_four?.own&&s.known_four?.opponent&&
 ['own','opponent'].every(k=>s[k].length&&s[k].length+(s.bench[k]?.length||0)<=2)&&
 !Object.values(l.pokemon.opponent).some(r=>r.hp===undefined);
}
function points(dex,row,allowed,hi){
 if(row.sp)return {...row.sp};if(!allowed?.length)return null;
 const spe=allowed[hi?allowed.length-1:0],moves=row.moves.map(m=>dex.moves.get(m));
 const physical=moves.filter(m=>m.category==='Physical').length,special=moves.filter(m=>m.category==='Special').length;
 const e={hp:0,atk:0,def:0,spa:0,spd:0,spe};let left=66-spe;
 const stats=hi?[physical>special?'atk':'spa','hp','spd','def',physical>special?'spa':'atk']:['hp',physical>special?'atk':'spa','def','spd',physical>special?'spa':'atk'];
 for(const k of stats){e[k]=Math.min(32,left);left-=e[k];}
 return e;
}
function build(args){
 if(!ready(args.sample,null))return {reason:'not fully accounted terminal material'};
 return buildKnownFoeWorlds(args);
}
// Shared, read-only sampler for a publicly accounted enemy with 1–2 remaining.
// Its caller must independently validate its decision phase and own state.
function buildKnownFoeWorlds({dex,ctx,sample,deadline=Infinity,source=null}){
 if(!sample?.scenario?.known_four?.opponent||!sample.scenario.opponent.length||
    sample.scenario.opponent.length+(sample.scenario.bench?.opponent?.length||0)>2)return {reason:'unknown or oversized foe material'};
 const {model,calibration:c}=source||data(dex),obs=forecast({dex,model,calibration:c,publicLines:ctx.public_prefix,seat:ctx.seat,ownRegistration:ctx.own_registration,mode:'order'});
 if(obs.observed.bad)return {reason:'ambiguous public belief'};
 const s=sample.scenario,ids=[...s.opponent,...s.bench.opponent].map(r=>r.species),families=ids.map(sp=>family(dex,sp));
 const members=families.map(f=>obs.member[f]),unknown=members.map(m=>m?.unknown??1);
 if(unknown.some(p=>p>=.90)||members.some(m=>!m.entries.length))return {reason:'insufficient compatible registered support',unknown};
 const options=members.map((m,i)=>m.entries.map(e=>{
  const r=decode(catalog,ref(e.key)),sp=dex.species.get(ids[i]);
  return {r,e,known:sample.ledger.pokemon.opponent[ids[i]],native:sp,points:m.points[e.key]};
 }).filter(v=>v.native.isMega?id(v.r.formOnMega)===v.native.id:id(v.r.species)===v.native.id));
 if(options.some(x=>!x.length))return {reason:'no compatible revealed form',unknown};
 const all=options.length===1?options[0].map(x=>[x]):options[0].flatMap(a=>options[1].map(b=>[a,b]));
 const allowed=all.filter(xs=>distinct(xs.map(x=>id(x.r.item)).filter(Boolean))&&
 xs.every(x=>x.known.item_active!==true||!x.known.item||id(x.r.item)===x.known.item));
 if(!allowed.length)return {reason:'no compatible joint item roster',unknown};
 const whole=new Map();
 for(const ent of obs.whole.entries){const keys=new Set(ent.key.split('|'));for(const pair of allowed){
  if(pair.every(x=>keys.has(x.e.key))){const k=pair.map(x=>x.e.key).join('|');whole.set(k,(whole.get(k)||0)+ent.p);}
 }}
 const sig=pair=>pair.map(x=>x.e.key).join('|');
 allowed.sort((a,b)=>(whole.get(sig(b))||0)-(whole.get(sig(a))||0)||b.reduce((p,v)=>p*v.e.p,1)-a.reduce((p,v)=>p*v.e.p,1)||sig(a).localeCompare(sig(b)));
 const a=allowed[0],contrast=allowed.find(x=>sig(x)!==sig(a)&&x.some((v,i)=>id(v.r.item)!==id(a[i].r.item)||id(v.r.formOnMega)!==id(a[i].r.formOnMega)))||allowed.find(x=>sig(x)!==sig(a))||a;
 const scenarios=[],sources=[];
 for(const [i,pair] of [a,contrast].entries()){
  if(performance.now()>=deadline)return {reason:'belief deadline',unknown};
  const rows=pair.map(x=>({species:x.native.id,item:x.known.item_active===false?'':x.r.item,
   ability:x.known.ability_evidence&&x.known.ability?x.known.ability:x.native.isMega?x.native.abilities['0']:x.r.ability,
   moves:x.r.moves.map(id),nature:x.r.nature||'Serious',evs:points(dex,x.r,x.points,!!i)}));
  if(rows.some(x=>!x.evs))return {reason:'unsupported legal stat endpoints',unknown};
  const fixed={...structuredClone(s),opponent:rows.slice(0,s.opponent.length),bench:{own:structuredClone(s.bench.own),opponent:rows.slice(s.opponent.length)}};
  scenarios.push(fixed);sources.push({sets:pair.map(x=>x.e.key),wholeObserved:whole.has(sig(pair)),points:rows.map(x=>x.evs)});
 }
 if(JSON.stringify(scenarios[0])===JSON.stringify(scenarios[1]))return {reason:'no distinct uncertainty scenario',unknown};
 return {scenarios,ledger:sample.ledger,unknown,sources};
}
module.exports={build,buildKnownFoeWorlds,ready,points,data,split,catalog};
