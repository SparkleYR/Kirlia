'use strict';
// Opt-in offline POSTGAME review. Reads only saved public forecast requests
// (no live event/device/network input). A newer public revision cancels old
// worker work; this parent maps against its reconstructed legal request and
// publishes timely stages only.
const fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {owner,realCommand}=require('./strategy_eval.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');

async function reviewPosition(watchdog,{revision,request,arm='staged',deadlineMs=18000,budget=8192,onStage}){
 if(!Number.isSafeInteger(revision)||revision<0)throw Error('Distinct nonnegative public revision required');
 if(!Number.isFinite(deadlineMs)||deadlineMs<=0||!Number.isSafeInteger(budget)||budget<=0)throw Error('Positive deadline and choose ceiling required');
 const startedAt=performance.now(),deadlineAt=startedAt+deadlineMs;
 const change=watchdog.invalidate(revision);
 if(change.ignored)return {state_revision:revision,current_revision:watchdog.stateRevision,stale:true,choice:null,reason:'stale_state'};
 if(!request?.joint||!request.scenarios?.length)return {state_revision:revision,current_revision:watchdog.stateRevision,
  stale:false,choice:null,reason:'nonjoint_or_missing_forecast'};
 // Reconstruct only an assumed forecast world. The parent does not possess
 // true opposition sets. The actual policy may validate across more worlds.
 const battle=createPosition(owner,request.scenarios[0],request.ledger,0);
 try{
  const legal=owner.legal(battle,0).filter(c=>request.scenarios[0].allow_mega?.own||!c.includes('mega'));
  if(!legal.length)return {state_revision:revision,stale:false,choice:null,reason:'no_legal_fallback'};
  const result=await watchdog.decide({request,arm,options:{maxChoose:budget},stateRevision:revision,
   deadlineAt,decisionStartedAt:startedAt,legal,fallback:legal[0],map:actions=>realCommand(battle.p1,actions),
   onIncumbent:update=>{
    // Accepted stage output itself must be before the cutoff, from the
    // currently visible public revision. Telemetry is emitted later even
    // if it is stale; no stale command is sent to the caller as a choice.
    if(watchdog.isCurrent(revision)&&performance.now()<deadlineAt&&onStage)
     onStage({kind:'timely_stage',state_revision:revision,stage:update.incumbent.stage??null,
      nodes:update.incumbent.nodes??null,choice:update.choice,accepted_at:update.incumbent.accepted_at,
      published_at:performance.now(),deadline_at:deadlineAt});
   }});
  const choice=watchdog.currentChoice(result);
  return {...result,choice,stale:!watchdog.isCurrent(revision)||result.stale};
 }finally{battle.destroy();}
}
async function main(){
 const opt=n=>{const i=process.argv.indexOf(n);return i<0?null:process.argv[i+1];};
 const input=opt('--input');
 if(!input)throw Error('Usage: node tools/review_clock_position.cjs --input saved-forecast.jsonl [--arm staged --deadline-ms 18000 --budget 8192 --replace-after-ms 100]');
 const rows=fs.readFileSync(input,'utf8').split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
 if(!rows.length||rows.some((r,i)=>!Number.isSafeInteger(r.revision)||r.revision<0||(i&&r.revision<=rows[i-1].revision)))
  throw Error('JSONL rows require strictly increasing revision and saved public request');
 const arm=opt('--arm')||'staged',deadlineMs=Number(opt('--deadline-ms')||18000),budget=Number(opt('--budget')||8192);
 const replace=opt('--replace-after-ms')===null?null:Number(opt('--replace-after-ms'));
 if(replace!==null&&(!Number.isFinite(replace)||replace<0))throw Error('Invalid replacement delay');
 const watchdog=new ClockWatchdog({policyModule:path.join(__dirname,'clock_policy.cjs')});
 const print=row=>console.log(JSON.stringify(row));
 try{
  print({kind:'worker_warmup',...await watchdog.warm()});
  const pending=[];
  for(const row of rows){
   const task=reviewPosition(watchdog,{revision:row.revision,request:row.request,arm,deadlineMs,budget,onStage:print})
    .then(result=>{
     // Choice is usable only while this revision remains current. Final
     // result after deadline is diagnostic, not another timely stage.
     const choice=watchdog.currentChoice(result);
     print({kind:'review_done',...result,choice,stale:result.stale||!watchdog.isCurrent(row.revision)});
     return result;
    });
   if(replace===null)await task;
   else{pending.push(task);if(row!==rows.at(-1))await new Promise(resolve=>setTimeout(resolve,replace));}
  }
  await Promise.all(pending);
 }finally{await watchdog.close();}
}
if(require.main===module)main().catch(error=>{console.error(String(error.stack||error));process.exitCode=1;});
module.exports={reviewPosition};
