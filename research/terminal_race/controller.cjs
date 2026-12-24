'use strict';
const {performance}=require('node:perf_hooks');
const actor=require('../../tools/recovery_slot_remap_bot.cjs');
const {buildSample,menuPub,normalize}=require('../../tools/recovery_projection.cjs');
const {publicLines}=require('../../tools/offline_arena.cjs');
const {key,actions}=require('../../tools/recovery_actions.cjs');
const {makePublicContext}=require('../shared_student_v2/features.cjs');
const {publicSlate}=require('../shared_slate_v2/slate.cjs');
const {ClockWatchdog}=require('../../tools/clock_watchdog.cjs');
const W=require('./worlds.cjs');
function rootSlate(dex,ctx,s,actor,legal,pub){
 const v=publicSlate(dex,ctx,legal,actor);const cmds=[actor],pick=tag=>{
  const i=v.sources.indexOf(tag);if(i<0)return;
  const c=v.commands[i];if(!cmds.includes(c)&&cmds.length<3)cmds.push(c);
 };
 ['direct-pressure-priority','defensive-preservation','tempo-disruption','defensive-switch','remaining-pressure','v1-disagreement-query'].forEach(pick);
 const compact=s.active.filter(m=>m&&!m.fainted&&m.hp>0).length===1;
 const candidates=cmds.map(c=>{
  const a=actions(s,c,pub);if(!a)return null;
  return compact&&a.length===1?[{...a[0],slot:0}]:a;
 });
 if(candidates.some(x=>!x)||new Set(candidates.map(key)).size!==candidates.length)return null;
 return {cmds,candidates};
}
async function start(seat,kind='racer'){
 const a=await actor.start({'bot-side':seat?'opponent':'trainer'});
 if(kind==='actor')return a;
 const worker=new ClockWatchdog({policyModule:require.resolve('./race.cjs')});
 try{await worker.warm();const {dex}=require('../../tools/strategy_eval.cjs'); W.data(dex);}catch(e){await Promise.allSettled([worker.close(),a.close()]);throw e;}
 return {i:seat,journal:[],close:async()=>{await Promise.all([worker.close(),a.close()]);},async choose(b,registered,revision,turnStart,legal){
  const deadline=turnStart+3000,soft=deadline-100,raw=await a.choose(b,registered,revision,turnStart,legal),record=a.journal.at(-1);
  let choice=raw,rec={...record,racer:{attempted:false,eligible:false,reason:'actor unavailable',raw_anchor:raw}};
  const finish=()=>{rec.racer.changed=choice!==raw;rec.final_ms=performance.now()-turnStart;rec.expired||=rec.final_ms>=3000;this.journal.push(rec);return choice;};
  worker.invalidate(revision);
  if(record.generic_fallback||record.cutoff_lower_bound||record.native_calls>=474||performance.now()>=soft)return finish();
  const lines=publicLines(b),ownTeam=registered[seat],built=buildSample({b,i:seat,ownTeam,revision,lines});
  const {sample,pub,unsupported}=built;
  if(!W.ready(sample,unsupported)){rec.racer.reason=unsupported?'public mechanics unsupported':'not fully accounted terminal material';return finish();}
  rec.racer.eligible=true;
  const ctx=makePublicContext(b.sides[seat],ownTeam,seat,lines),hyp=W.build({dex:b.dex,ctx,sample,deadline:soft});
  rec.racer.unknown=hyp.unknown??null;
  if(!hyp.scenarios){rec.racer.reason=hyp.reason;return finish();}
  // Native slot remapping must remain paired through the actual command map.
  const slate=rootSlate(b.dex,ctx,b.sides[seat],raw,legal,menuPub(b.sides[seat],pub));
  if(!slate||slate.cmds.length<2){rec.racer.reason='incompatible alternatives';return finish();}
  if(performance.now()+50>=soft){rec.racer.reason='after public prep deadline';return finish();}
  const map=new Map(slate.candidates.map((a,i)=>[key(a),slate.cmds[i]]));rec.racer.attempted=true;
  rec.racer.source=hyp.sources;rec.racer.slate=slate.cmds;
  const res=await worker.decide({request:{ledger:hyp.ledger,scenarios:hyp.scenarios,candidates:slate.candidates},arm:'terminal-race',
   stateRevision:revision,decisionStartedAt:turnStart,deadlineAt:soft,legal,fallback:raw,options:{maxChoose:480-record.native_calls,softMs:Math.max(0,soft-performance.now())},
   map(x){return x?.[0]?.slate?.[0]?map.get(key(x[0].slate[0]))??null:null;},
   onIncumbent(e){
    if(worker.isCurrent(revision)&&e.state_revision===revision&&e.incumbent.stage==='terminal-race'&&e.incumbent.complete===true&&performance.now()<soft&&legal.includes(e.choice)){
     choice=e.choice;rec.racer.grid=e.incumbent.racing;rec.racer.completed=true;
    }
   }});
  if(res.stale)throw Error('superseded racing result');
  rec.racer.reason=res.completion?.reason??res.reason;rec.racer.timeout=!!res.timed_out;
  rec.racer.native_calls=res.nodes_observed_at_cutoff??0;rec.native_calls+=rec.racer.native_calls;rec.cutoff_lower_bound||=!!res.node_count_lower_bound;
  if(rec.native_calls>480)throw Error('Shared native count exceeded');
  // If a late worker retirement occurs, do not block the accepted incumbent.
  if(performance.now()>=deadline)choice=raw;
  return finish();
 }};
}
module.exports={start,rootSlate};
