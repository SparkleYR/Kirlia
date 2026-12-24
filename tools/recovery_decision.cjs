'use strict';
const {performance}=require('node:perf_hooks');
const {owner}=require('./strategy_eval.cjs');
const {publicLines,board,ruleCmd}=require('./offline_arena.cjs');
const {key,menuMap}=require('./recovery_actions.cjs');
const {buildSample,correctForecast,menuPub}=require('./recovery_projection.cjs');
const now=()=>performance.now();
function ranked(slate,map){
 const seen=new Set(),r=[];for(const [index,a] of (slate||[]).entries()){
  if(!Array.isArray(a)||!a.length)continue;const c=map.get(key(a));
  if(c&&!seen.has(c)){r.push({command:c,actions:a,rank:index+1});seen.add(c);}
 }return r;
}
async function bounded(f,deadline){
 const ms=deadline-now();if(ms<=0)return {ok:false,timeout:true};let timer;
 try{return await Promise.race([Promise.resolve().then(f).then(v=>now()<deadline?{ok:true,value:v}:{ok:false,timeout:true},e=>({ok:false,timeout:/clock|timeout|deadline/.test(e.message||'')})),new Promise(r=>{timer=setTimeout(()=>r({ok:false,timeout:true}),Math.ceil(ms));})]);}
 finally{clearTimeout(timer);}
}
async function decide({b,i,ownTeam,revision,watchdog:w,forecast:f=null,refine=false,deadlineMs=3000,budget=480,turnStart=now(),legal=owner.legal(b,i),onFirst=null,excludeUnsupported=false,reserve=null,onReserve=null,deliveryMarginMs=0}){
 if(![0,1].includes(i)||!Array.isArray(ownTeam)||!legal?.length||!Number.isInteger(budget)||budget<2||!Number.isFinite(deadlineMs)||deadlineMs<=0)throw Error('Invalid offline decision contract');
 const side=b.sides[i],foeId='p'+(2-i),deadlineAt=turnStart+deadlineMs,softAt=deadlineAt-Math.max(30,Math.min(180,deadlineMs*.06));
 w.invalidate(revision);const current=()=>{if(!w.isCurrent(revision))throw Error('Superseded offline decision');};current();
 const phase_ms={legal_menu:Math.max(0,now()-turnStart)};let last=now();const mark=k=>{const t=now();phase_ms[k]=(phase_ms[k]||0)+t-last;last=t;};
 const rec={first_valid_ms:null,final_ms:null,native_calls:0,generic_fallback:true,fallback_kind:null,expired:false,changed_from_actor:false,quality_scope:'ordinary',stage:null,completed_batches:0,worlds:0,phase_ms,
   decision_budget_ms:deadlineMs,native_ceiling:budget,cutoff_lower_bound:false,actor_dispatched:null,verifier_dispatched:null,soft_stop:false};
 let early=null,chosen=null,backup=null,proposals=[],lastMap=[];
 const finish=reason=>{current();const choice=chosen||backup||legal[0];if(!legal.includes(choice))throw Error('Mapped offline command outside native menu');
  rec.generic_fallback=!chosen;rec.fallback_kind=chosen?null:backup?(rec.reserve?.changed?'public-spread-reserve':'public-rule'):'first-legal';rec.final_ms=now()-turnStart;rec.expired||=rec.final_ms>=deadlineMs;
  rec.changed_from_actor=!!early&&choice!==early;rec.reason=reason;return {choice,early,record:rec};};
 if(now()>=deadlineAt)return finish('deadline before public state');
 const lines=publicLines(b);const pub=board(lines);const safeBattle={dex:b.dex,field:{terrain:b.field.terrain},sides:i?[{id:foeId},side]:[side,{id:foeId}]};
 const immediate=ruleCmd(safeBattle,i,legal,pub);if(now()<deadlineAt&&legal.includes(immediate))backup=immediate;mark('public_backup');
 if(backup&&onReserve)onReserve(backup,revision,now()-turnStart);
 if(now()>=deadlineAt)return finish('deadline after public backup');
 if(reserve&&backup){
  // Supplemental, bounded FALLBACK only. Never publish it as an actor or a
  // native rollout; normal submit() always takes precedence when it succeeds.
  const until=Math.min(now()+6,deadlineAt-20);
  if(now()<until){
   const r=reserve({dex:b.dex,side,legal,pub,lines,ownTeam,baseline:backup,until});
   if(now()<until&&legal.includes(r.choice)){
    backup=r.choice;if(r.changed&&onReserve)onReserve(backup,revision,now()-turnStart);const {choice,...audit}=r;rec.reserve={...audit,ready_ms:now()-turnStart};
   }
   mark('public_spread_reserve');
  }
 }
 const {sample,pub:corrected,unsupported}=buildSample({b,i,ownTeam,revision,lines});
 if(!sample){rec.quality_scope='ambiguous-public-state';return finish('ambiguous public state');}
 const map=menuMap(side,legal,menuPub(side,corrected));mark('projection');
 if(unsupported)rec.quality_scope='verification-not-supported';if(now()>=deadlineAt)return finish('deadline after projection');
 async function submit(request,arm,verify){
  const dispatchCut=verify?softAt:deadlineAt-Math.max(0,Math.min(20,deliveryMarginMs));
  const r=await w.decide({request,arm,stateRevision:revision,deadlineAt:dispatchCut,decisionStartedAt:turnStart,legal,fallback:legal[0],
   options:{maxChoose:budget-rec.native_calls,softMs:Math.max(0,dispatchCut-now()-15)},map(a){lastMap=ranked(a?.[0]?.slate,map);return lastMap[0]?.command||null;},
   onIncumbent(e){if(!w.isCurrent(revision)||e.state_revision!==revision||now()>=dispatchCut||!lastMap.length||lastMap[0].command!==e.choice||!Number.isFinite(e.incumbent.accepted_at)||e.incumbent.accepted_at<turnStart||e.incumbent.accepted_at>=dispatchCut)return;
    if(verify&&(!early||e.incumbent.stage!=='verified-grid'||e.incumbent.complete!==true))return;
    chosen=e.choice;rec.stage=e.incumbent.stage;
    if(!early){early=chosen;rec.first_valid_ms=e.incumbent.accepted_at-turnStart;rec.seed_rank=lastMap[0].rank;proposals=lastMap.slice(0,3);if(onFirst)onFirst(chosen,revision);}
    else if(verify){rec.completed_batches++;rec.comparison_cells=e.incumbent.cells;}
   }});
  current();if(r.stale)throw Error('Superseded offline decision');
  rec.native_calls+=r.nodes_observed_at_cutoff??0;rec.cutoff_lower_bound||=!!r.node_count_lower_bound;
  if(verify)rec.soft_stop||=!!r.timed_out;else rec.expired||=!!r.timed_out;
  const tag=verify?'verifier':'actor';rec[tag+'_dispatched']=r.dispatch_ms!=null;rec[tag+'_dispatch_ms']=r.dispatch_ms??null;
  rec[tag+'_worker_cold']=!!r.worker_cold;rec[tag+'_worker_ready_ms']=r.worker_ready_ms??null;rec[tag+'_exit']=r.reason;rec[tag+'_completion']=r.completion?.reason??null;
  if(rec.native_calls>budget)throw Error('Shared offline native ceiling exceeded');mark(tag);
 }
 await submit({joint:true,scenarios:[sample.scenario],ledger:sample.ledger,...(excludeUnsupported&&unsupported?{verification_unsupported:true}:{})},'recovery-seed',false);
 if(!early)return finish('actor unavailable');if(!refine)return finish('actor only');if(unsupported||!f)return finish('unverified forecast boundary');
 if(proposals.length<2||rec.cutoff_lower_bound||rec.native_calls+6>budget||now()+30>=softAt){rec.soft_stop=true;return finish('no verification budget');}
 // A prior Python retirement is auxiliary. It cannot block this turn's seed.
 const d=await bounded(()=>f.drain(),softAt);current();if(!d.ok){rec.soft_stop=true;return finish('auxiliary retirement unavailable');}
 const z=await bounded(()=>f.requestUntil(sample,softAt),softAt);current();mark('forecast');
 if(!z.ok||z.value?.model_id!==f.modelId||z.value?.status!=='scenarios_only'){rec.soft_stop||=!!z.timeout;return finish('forecast unavailable');}
 const fixed=correctForecast(z.value.request,sample);if(!fixed)return finish('incompatible forecast');
 rec.worlds=fixed.scenarios.length;if(now()+30>=softAt){rec.soft_stop=true;return finish('no time after forecast');}
 await submit({...fixed,candidates:proposals.map(r=>r.actions)},'recovery-verify',true);
 return finish(rec.completed_batches?'complete matched comparison':'retained actor');
}
module.exports={decide,ranked,bounded};
