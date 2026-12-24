'use strict';
// Public-only nominator: uses native isolated examples as features, not the
// actual game outcomes or simulator continuation oracle.
const {owner,sim,dex}=require('../../tools/strategy_eval.cjs');
const {analyze}=require('../meta_engine/engine.cjs');
const prior=require('../meta_only/observed-sets.json');
const {N}=require('../distillation_v2/encoder.cjs');
const {performance}=require('node:perf_hooks');
const id=x=>dex.toID(x),family=x=>id(dex.species.get(x).baseSpecies);
const clean=xs=>[...new Set(xs)];
const guards=new Set(['protect','detect','spikyshield','silktrap','kingsshield','banefulbunker','burningbulwark','endure']);
const ix=Object.fromEntries(N.map((k,i)=>[k,i]));
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const avg=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
function score(analytic,rows,hp){
 const damage=analytic.damage,foes=clean(analytic.hypotheses.filter(h=>h.slot!=='preview').map(h=>family(h.species)));
 const mine=clean(Object.keys(hp.own).map(family)),threat={};
 for(const f of mine)threat[f]=Math.max(0,...damage.filter(d=>d.side==='opponent'&&family(d.target)===f).map(d=>clamp((d.max/100)/(hp.own[f]||1),0,2)));
 return rows.map(r=>{
  let defensive=0,invalid=0;
  const hits=new Map(),covered=new Set();
  for(const x of r.actions){
   const af=family(x.actor),v=threat[af]||0;
   if(x.kind==='switch'){defensive+=Math.min(1.5,v)*.32;continue;}
   const move=dex.moves.get(x.move);
   if(guards.has(move.id)){defensive+=Math.min(1.5,v)*.42;continue;}
   if(move.category==='Status')continue;
   const candidate=damage.filter(d=>d.side==='own'&&family(d.actor)===af&&d.move===x.move&&
    (!x.mega||dex.species.get(d.actor).isMega));
   let targets=x.target_side==='ally'?[]:x.target?[family(x.target)]:['allAdjacentFoes','allAdjacent'].includes(move.target)?foes:[];
   for(const f of targets){
    const matching=candidate.filter(d=>family(d.target)===f);
    if(!matching.length)continue;
    covered.add(af+'|'+move.id+'|'+f);const t=hp.foe[f]||1;
    const strength=matching.map(d=>.55*clamp(d.min/100/t,0,1.5)+.45*clamp(d.max/100/t,0,1.5));
    const u=.6*avg(strength)+.4*Math.min(...strength),p=matching.some(d=>d.priority>0);
    const prev=hits.get(f)||{hit:0,prio:0};prev.hit+=u;prev.prio+=p&&u>=.6?.25:0;hits.set(f,prev);
    if(matching.every(d=>d.max===0))invalid+=.3;
    if(p&&u>=.65)defensive+=Math.min(v,1.5)*.20;
   }
  }
  const x=r.features;
  const pressure=[...hits.values()].reduce((s,v)=>s+clamp(v.hit,0,1.15)+v.prio,safe(0))+
   .06*(x[ix.mega]||0)-invalid-.25*(x[ix.ally_damage]||0)-.25*(x[ix.fakeout_waste]||0);
  const preserve=defensive+.18*(x[ix.speed_control]||0)+.15*(x[ix.team_support]||0)+.18*(x[ix.heal]||0)+.18*(x[ix.switch_pressure_gain]||0)
   -.55*(x[ix.guard_repeat]||0)-.25*(x[ix.double_guard]||0)+.18*pressure;
  return {cmd:r.cmd,pressure,preserve,evidence:covered.size};
 });
}
function safe(v){return Number.isFinite(v)?v:0;}
function select(s){
 const a=s[0],ret=[];
 for(const [metric,margin,source] of [['pressure',.12,'pressure'],['preserve',.15,'preservation-tempo']]){
  const top=s.slice(1).filter(z=>!ret.some(e=>e.cmd===z.cmd)&&(metric!=='pressure'||z.evidence>0)).sort((x,y)=>y[metric]-x[metric]||x.cmd.localeCompare(y.cmd))[0];
  if(top&&top[metric]-a[metric]>=margin)ret.push({...top,source,margin:top[metric]-a[metric]});
 }
 return ret;
}
function runPolicy(req,arm,emit=()=>{},opt={}){
 if(arm!=='public-fork-nominator'||!req.rows?.length||req.rows.length>6||!req.publicLines?.length)throw Error('Invalid public disagreement request');
 const start=performance.now(),stop=start+Math.max(0,Math.min(opt.remainingMsAtDispatch??3000,opt.softMs??2800)-40);
 const cap=opt.maxChoose;if(!Number.isInteger(cap)||cap<1)throw Error('Bad native budget remainder');
 let nodes=0,aborted=null;const proto=sim.Battle.prototype,orig=proto.choose;
 proto.choose=function(...args){if(performance.now()>=stop||nodes>=cap){aborted=nodes>=cap?'native budget':'nomination clock';throw Error(aborted);}nodes++;opt.onNode?.();return orig.apply(this,args);};
 try{
  const analytic=analyze({owner,prior,publicLines:req.publicLines,ownRegistration:req.ownRegistration,ownRequest:req.ownRequest,seat:req.seat});
  if(aborted||performance.now()>=stop)return {complete:false,nodes,reason:aborted||'nomination clock'};
  if(!analytic.coverage.damageWorlds||!analytic.damage.length)return {complete:false,nodes,reason:'no native source-backed complete damage world'};
  const scores=score(analytic,req.rows,req.hp),chosen=select(scores);
  if(!chosen.length)return {complete:false,nodes,reason:'no sufficient public disagreement'};
  const result={stage:'public-disagreement',complete:true,nodes,actions:[{slate:[chosen[0].cmd]}],
   nomination:{chosen,scores,worlds:analytic.coverage.damageWorlds,registrations:analytic.coverage.registrations,speedProjected:analytic.coverage.speedProjected}};
  emit(result);return result;
 }finally{proto.choose=orig;}
}
module.exports={runPolicy,score,select};
