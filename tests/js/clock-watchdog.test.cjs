'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {performance}=require('node:perf_hooks');
const {ClockWatchdog,inspectCandidate}=require('../../tools/clock_watchdog.cjs');
const {reviewPosition}=require('../../tools/review_clock_position.cjs');

const fixture=`
'use strict';
const pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
module.exports.runPolicy=(request,arm,emit,options)=>{
 const count=n=>{for(let i=0;i<n;i++)options.onNode();};
 if(arm==='stuck-before-first'){count(17);pause(10000);return {actions:[{command:'late'}],stage:'late',nodes:99};}
 if(arm==='error')throw Error('synthetic worker failure');
 if(arm==='review-old'){
  count(11);emit({actions:[{actor:'garchomp',move:'dragonclaw',target:'heatran',target_side:'foe'}],stage:'actor',nodes:1});
  pause(10000);
  return {actions:[{actor:'garchomp',move:'protect'}],stage:'old-late',nodes:99};
 }
 if(arm==='review-new'){count(2);return {actions:[{actor:'garchomp',move:'protect'}],stage:'new-final',nodes:2};}
 count(1);const early={actions:[{command:'early'}],stage:'actor',nodes:1};
 emit(early);
 if(arm==='stuck-after-first'){pause(10000);return {actions:[{command:'late'}],stage:'late',nodes:99};}
 if(arm==='invalid'){count(1);emit({actions:[{command:'illegal'}],stage:'illegal',nodes:2});return null;}
 count(1);return {actions:[{command:'final'}],stage:'final',nodes:2};
};
`;
async function withWorker(fn){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kirlia-clock-watchdog-'));
 const modulePath=path.join(dir,'synthetic.cjs');
 fs.writeFileSync(modulePath,fixture);
 const watchdog=new ClockWatchdog({policyModule:modulePath,startupTimeoutMs:20000});
 try{await fn(watchdog);}
 finally{await watchdog.close();fs.rmSync(dir,{recursive:true,force:true});}
}
function params(arm,budget=250,map=actions=>actions[0].command){
 const start=performance.now();
 return {request:{},arm,decisionStartedAt:start,deadlineAt:start+budget,legal:['fallback','early','final','late'],fallback:'fallback',map};
}

test('parent reject is deterministic even when mapping crosses the cutoff',()=>{
 let time=8;
 const legal=new Set(['valid']);
 const update={actions:[{}]};
 let n=0;
 const late=inspectCandidate(update,{deadlineAt:10,legal,map:()=>{n++;time=10;return 'valid';},now:()=>time});
 assert.equal(late.accepted,false);
 assert.equal(late.late,true);
 assert.equal(late.reason,'mapped_at_or_after_deadline');
 assert.equal(late.mapping_ms,2);
 const lateArrival=inspectCandidate(update,{deadlineAt:10,legal,map:()=>{n++;return 'valid';},now:()=>time});
 assert.equal(lateArrival.accepted,false);
 assert.equal(lateArrival.reason,'received_at_or_after_deadline');
 assert.equal(n,1,'late arrival must not invoke mapper');
});

test('warm worker emits two legal incumbents and selects only completed on-time mapping',async()=>{
 await withWorker(async w=>{
  const start=await w.warm();
  assert.equal(start.cold,true);
  assert.ok(start.worker_ready_ms>=0);
  const good=await w.decide(params('quick',2000));
  assert.equal(good.choice,'final');
  assert.equal(good.reason,'complete');
  assert.equal(good.fallback_used,false);
  assert.equal(good.accepted,2);
  assert.equal(good.nodes_observed_at_cutoff,2);
  assert.equal(good.node_count_lower_bound,false);
  assert.equal(good.worker_cold,false);
  assert.ok(good.incumbent.accepted_at<good.deadline_at);
  assert.equal(good.worker_restarts,0);
  const invalid=await w.decide(params('invalid',2000));
  assert.equal(invalid.choice,'early');
  assert.equal(invalid.rejected,1);
  assert.equal(invalid.worker_generation,good.worker_generation);
  assert.equal(w.currentChoice(good),null,'completed older revision must not publish after a newer review');
 });
});

test('stuck worker after first incumbent is killed; next decision recycles worker',async()=>{
 await withWorker(async w=>{
  await w.warm();
  const result=await w.decide(params('stuck-after-first',500));
  assert.equal(result.reason,'timeout');
  assert.equal(result.choice,'early');
  assert.equal(result.termination_requested,true);
  assert.equal(result.accepted,1);
  assert.equal(result.incumbent.stage,'actor');
  assert.ok(result.incumbent.accepted_at<result.deadline_at);
  const next=await w.decide(params('quick',5000));
  assert.equal(next.choice,'final');
  assert.ok(next.worker_generation>result.worker_generation);
  assert.equal(next.worker_restarts,1);
 });
});

test('stuck first result produces legal fallback and no late credit',async()=>{
 await withWorker(async w=>{
  await w.warm();
  const result=await w.decide(params('stuck-before-first',500));
  assert.equal(result.reason,'timeout');
  assert.equal(result.choice,'fallback');
  assert.equal(result.fallback_used,true);
  assert.equal(result.accepted,0);
  assert.equal(result.nodes_observed_at_cutoff,17,'pre-incumbent work must remain visible');
  assert.equal(result.node_count_lower_bound,true);
  assert.ok(result.node_snapshot_at>=result.deadline_at);
  assert.equal(result.incumbent,null);
  assert.equal(result.termination_requested,true);
 });
});

test('synthetic worker final cannot become incumbent through blocked late mapping',async()=>{
 await withWorker(async w=>{
  await w.warm();
  const p=params('quick',500);
  let mapped=false;
  p.map=actions=>{
   mapped=true;
   // Deliberately block the *parent mapper*, delaying timer delivery.
   // Monotonic absolute time must still reject the completed mapping.
   while(performance.now()<p.deadlineAt+10){}
   return actions[0].command;
  };
  const r=await w.decide(p);
  assert.equal(r.choice,'fallback');
  assert.equal(r.accepted,0);
  assert.equal(r.reason,'timeout');
  assert.equal(r.termination_requested,true);
  assert.ok(r.returned_after_deadline);
  if(mapped){assert.ok(r.late>=1);assert.ok(r.events.some(e=>e.reason==='mapped_at_or_after_deadline'));}
 });
});

test('expired upstream cutoff does not start a new worker, and invalid fallback is rejected',async()=>{
 await withWorker(async w=>{
  const p=params('quick',250);
  p.deadlineAt=performance.now()-1;
  const r=await w.decide(p);
  assert.equal(r.choice,'fallback');
  assert.equal(r.reason,'deadline_already_elapsed');
  assert.equal(r.worker_restarts,0);
  assert.equal(w.workersStarted,0);
  assert.throws(()=>w.decide({...params('quick'),fallback:'illegal'}),/Fallback must be prevalidated/);
 });
});

function reviewRequest(moveOrder){
 const own={species:'garchomp',moves:moveOrder,ability:'roughskin'};
 const opponent={species:'heatran',moves:['earthpower','protect'],ability:'flashfire'};
 return {joint:true,depth:1,scenarios:[{own:[own],opponent:[opponent],
  allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:true},use_actor:true}],
  ledger:{turn:3,pokemon:{own:{garchomp:{hp:.7}},opponent:{heatran:{hp:.5}}}}};
}
test('actual offline review path cancels stale revision with real legal mapping and cannot overwrite newer state',async()=>{
 await withWorker(async w=>{
  await w.warm();
  let firstStage;
  const accepted=new Promise(resolve=>{firstStage=resolve;});
  const publications=[];
  const old=reviewPosition(w,{revision:10,request:reviewRequest(['dragonclaw','protect']),arm:'review-old',deadlineMs:5000,
   onStage:r=>{publications.push(r);firstStage(r);}});
  // The old initial command was actually mapped legally against revision 10.
  // New state arrives only after that specific event, not a timing guess.
  let timer;
  const initial=await Promise.race([accepted,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('missing initial stage')),6000);})]);
  clearTimeout(timer);
  assert.equal(initial.state_revision,10);
  assert.match(initial.choice,/move 1 1/);
  const next=reviewPosition(w,{revision:11,request:reviewRequest(['protect','dragonclaw']),arm:'review-new',deadlineMs:5000,
   onStage:r=>publications.push(r)});
  const retired=await old;
  assert.equal(retired.reason,'stale_state');
  assert.equal(retired.stale,true);
  assert.equal(retired.choice,null);
  assert.equal(retired.incumbent,null);
  assert.equal(retired.nodes_observed_at_cutoff,11);
  assert.equal(retired.termination_requested,true);
  assert.equal(w.currentChoice(retired),null);
  const current=await next;
  assert.match(current.choice,/move 1/);
  assert.equal(current.state_revision,11);
  assert.equal(current.stale,false);
  assert.equal(current.incumbent.stage,'new-final');
  assert.equal(current.nodes_observed_at_cutoff,2,'new generation must have a separate counter');
  assert.ok(current.worker_generation>retired.worker_generation);
  assert.equal(w.currentChoice(current),current.choice);
  assert.ok(publications.every(r=>r.accepted_at<r.deadline_at&&r.published_at<r.deadline_at));
  assert.deepEqual(publications.map(r=>r.state_revision),[10,11]);
  const delayed=await reviewPosition(w,{revision:10,request:reviewRequest(['dragonclaw','protect']),arm:'review-old',deadlineMs:5000});
  assert.equal(delayed.stale,true);
  assert.equal(delayed.choice,null);
  assert.equal(w.currentChoice(current),current.choice,'older delayed state must not kill new generation or invalidate its output');
 });
});
