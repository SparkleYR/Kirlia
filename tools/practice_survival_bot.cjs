'use strict';
const {performance}=require('node:perf_hooks');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {decide}=require('./recovery_decision.cjs');
const {wrap}=require('./recovery_slot_remap.cjs');
function eligible(r){const s=r?.scenarios?.[0];return !r?.verification_unsupported&&Number.isInteger(r?.ledger?.turn)&&r.ledger.turn>=1&&r.ledger.turn<=3&&s?.own?.length===2&&s?.opponent?.length===2;}
function transport(a,v,health,tele,entryRisk=true,supportCoverage=false){
 return {
  invalidate(r){a.invalidate(r);v.invalidate(r);},isCurrent(r){return a.isCurrent(r)&&v.isCurrent(r);},
  async decide(args){
   // Only the warmed actor processes the essential seed request. A slow search
   // can retire the verifier only, never this worker or its next-turn answer.
   const out=await a.decide(args);
   const base=out.incumbent?.actions?.[0]?.slate?.[0];
   if(out.stale||out.timed_out||!out.incumbent?.complete||!eligible(args.request)||!Array.isArray(base))return out;
   if(!health.available){tele.survival_exit='verifier parked';return out;}
   const cap=args.options.maxChoose-out.nodes_observed_at_cutoff;
   const cutoff=args.deadlineAt-300;
   if(cap<8||performance.now()+125>=cutoff||!a.isCurrent(args.stateRevision)){tele.survival_exit='no remaining budget';return out;}
   // An ambiguous first row may have been skipped in favor of a lower slate
   // row. Never compare that unaccepted actor against a different candidate.
   if(args.map([{slate:[base]}])!==out.choice){tele.survival_exit='unmapped comparison anchor';return out;}
   const vres=await v.decide({...args,request:{...args.request,incumbent:base},arm:supportCoverage?'support-verify':entryRisk?'survival-verify':'survival-pre-entry-ablation',
    deadlineAt:cutoff,options:{...args.options,maxChoose:cap,softMs:Math.max(0,cutoff-performance.now()-100)},
    map(raw){if(!a.isCurrent(args.stateRevision)||!v.isCurrent(args.stateRevision)||args.map([{slate:[raw?.[0]?.compared_against]}])!==out.choice)return null;return args.map(raw);},
    onIncumbent(e){
     if(!a.isCurrent(args.stateRevision)||!v.isCurrent(args.stateRevision)||e.state_revision!==args.stateRevision||
       performance.now()>=cutoff||e.incumbent?.stage!==(supportCoverage?'support-grid':'survival-grid')||e.incumbent.complete!==true)return;
     tele.survival=e.incumbent.progress;args.onIncumbent(e);
    }});
   tele.survival_exit=vres.reason;tele.survival_completion=vres.completion?.reason??null;
   tele.survival_calls=vres.nodes_observed_at_cutoff;
   tele.survival_timeout=!!vres.timed_out;
   if(vres.termination_requested)health.available=false;
   // Preserve essential-worker lifecycle and timeout statistics independently.
   // decide() checks the shared revision before it returns anything to the arena.
   return {...out,stale:out.stale||vres.stale||!a.isCurrent(args.stateRevision),
    nodes_observed_at_cutoff:out.nodes_observed_at_cutoff+vres.nodes_observed_at_cutoff,
    node_count_lower_bound:out.node_count_lower_bound||vres.node_count_lower_bound};
  }
 };
}
async function start(o,{entryRisk=false,supportCoverage=false}={}){
 const verifierModule=supportCoverage?require.resolve('./practice_support_policy.cjs'):require.resolve('./practice_survival_policy.cjs');
 const i=o['bot-side']==='trainer'?0:1,a=new ClockWatchdog({policyModule:require.resolve('./recovery_actor_policy.cjs')}),
  v=new ClockWatchdog({policyModule:verifierModule}),health={available:true};
 const close=()=>Promise.all([a.close(),v.close()]),t=performance.now(),setup={};
 try{setup.actor=await a.warm();}catch(e){await close();throw e;}
 try{setup.verifier=await v.warm();}catch(e){health.available=false;setup.verifier_error=e.message;}
 setup.total_ms=performance.now()-t;
 const journal=[],stats={computed:0,fallback:0,refined:0,expired:0,first_ms:[],final_ms:[]};
 return {i,setup,journal,stats,close,controller:supportCoverage?'support-coverage-challenger':entryRisk?'switch-entry-challenger':'survival-challenger',async choose(b,registered,revision,turnStart=performance.now(),legal=null){
  legal=legal||require('./recovery_menu.cjs').arenaLegal(require('./strategy_eval.cjs').owner,b,i);
  const tele={};const z=await decide({b,i,ownTeam:registered[i],revision,watchdog:wrap(transport(a,v,health,tele,entryRisk,supportCoverage),b,i,legal,tele),
   deadlineMs:3000,budget:480,turnStart,legal,excludeUnsupported:true});
  const r={...z.record,...tele,controller:supportCoverage?'offline-support-v1':entryRisk?'offline-survival-entry-v1':'offline-survival-v4'};
  if(tele.survival){r.completed_batches=1;r.reason=supportCoverage?'completed matched support comparison':'completed matched survival comparison';}
  else if(tele.survival_exit&&!r.generic_fallback)r.reason='retained actor: '+tele.survival_exit;
  stats[r.generic_fallback?'fallback':'computed']++;if(r.changed_from_actor)stats.refined++;if(r.expired)stats.expired++;
  if(r.first_valid_ms!=null)stats.first_ms.push(r.first_valid_ms);stats.final_ms.push(r.final_ms);
  journal.push({turn:b.turn,revision,...r});return z.choice;
 }};
}
module.exports={start,transport,eligible};
