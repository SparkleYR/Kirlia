'use strict';
// Parent-side monotonic wall-clock authority for offline benchmark decisions.
// It accepts only a locally mapped legal command before the supplied absolute
// cutoff. No worker timestamps, uncapped result, or late final are credited.
const path=require('node:path');
const {Worker}=require('node:worker_threads');
const {performance}=require('node:perf_hooks');

function inspectCandidate(update,{deadlineAt,legal,map,now=()=>performance.now()}){
 const arrival=now();
 if(arrival>=deadlineAt)return {accepted:false,late:true,mapping_ms:0,reason:'received_at_or_after_deadline',arrival_at:arrival};
 if(!update||!Array.isArray(update.actions)||!update.actions.length)
  return {accepted:false,late:false,mapping_ms:0,reason:'no_actions',arrival_at:arrival};
 const mappingStarted=now();
 let command,error;
 try{command=map(update.actions);}catch(e){error=String(e?.message||e);}
 const mappedAt=now(),mappingMs=mappedAt-mappingStarted;
 if(mappedAt>=deadlineAt)return {accepted:false,late:true,mapping_ms:mappingMs,reason:'mapped_at_or_after_deadline',arrival_at:arrival,mapped_at:mappedAt};
 if(error)return {accepted:false,late:false,mapping_ms:mappingMs,reason:'mapping_error',error,arrival_at:arrival,mapped_at:mappedAt};
 if(typeof command!=='string'||!legal.has(command))return {accepted:false,late:false,mapping_ms:mappingMs,reason:'not_legal',arrival_at:arrival,mapped_at:mappedAt};
 return {accepted:true,late:false,mapping_ms:mappingMs,command,arrival_at:arrival,mapped_at:mappedAt};
}

class ClockWatchdog {
 constructor({policyModule,workerPath=path.join(__dirname,'clock_worker.cjs'),startupTimeoutMs=30000,maxEvents=1000}={}){
  if(!policyModule)throw Error('Explicit synchronous policy module required');
  if(!Number.isFinite(startupTimeoutMs)||startupTimeoutMs<=0)throw Error('Invalid startup timeout');
  this.policyModule=path.resolve(policyModule);this.workerPath=path.resolve(workerPath);
  this.startupTimeoutMs=startupTimeoutMs;this.maxEvents=maxEvents;
  this.record=null;this.retiring=Promise.resolve();this.pending=null;
  this.workersStarted=0;this.terminationsRequested=0;this.nextId=0;this.closed=false;this.retirementError=null;this.stateRevision=-1;
 }
 _spawn(){
  const startedAt=performance.now();
  const worker=new Worker(this.workerPath,{workerData:{policyModule:this.policyModule}});
  const record={worker,startedAt,onlineAt:null,readyAt:null,ready:false,retired:false,generation:++this.workersStarted};
  this.record=record;
  record.readyPromise=new Promise((resolve,reject)=>{record.resolveReady=resolve;record.rejectReady=reject;});
  // A cold decision may expire before it starts awaiting startup.
  record.readyPromise.catch(()=>{});
  worker.once('online',()=>{record.onlineAt=performance.now();});
  worker.on('message',m=>this._message(record,m));
  worker.on('error',e=>this._failed(record,e));
  worker.on('exit',code=>{if(!record.retired)this._failed(record,Error('Worker exited '+code));});
  return record;
 }
 async _ensure(active=()=>true){
  await this.retiring;
  if(this.retirementError)throw Error('Prior worker termination could not be verified: '+this.retirementError);
  if(this.closed||!active())return null;
  if(!this.record)return this._spawn();
  return this.record;
 }
 _metrics(record){
  if(!record)return {worker_generation:null,worker_start_ms:null,worker_ready_ms:null,worker_init_ms:null};
  return {worker_generation:record.generation,worker_start_ms:record.onlineAt==null?null:record.onlineAt-record.startedAt,
   worker_ready_ms:record.readyAt==null?null:record.readyAt-record.startedAt,
   worker_init_ms:record.workerInitMs??null,worker_restarts:Math.max(0,this.workersStarted-1)};
 }
 _retire(record){
  if(!record||record.retired)return this.retiring;
  record.retired=true;
  if(this.record===record)this.record=null;
  if(!record.ready)record.rejectReady(Error('Worker retired'));
  this.terminationsRequested++;
  // Initiate termination before returning a deadline fallback, but do not
  // postpone that fallback waiting for the OS. Subsequent calls await this
  // promise before starting a replacement, preventing overlap/orphan work.
  const done=record.worker.terminate();
  this.retiring=Promise.all([this.retiring,done]).then(()=>{},error=>{this.retirementError=String(error?.message||error);});
  return this.retiring;
 }
 _failed(record,error){
  if(record.retired||this.record!==record)return;
  if(!record.ready)record.rejectReady(error);
  const d=this.pending;
  if(d&&d.record===record)this._finish(d,'worker_error',{error:String(error?.message||error),retire:true});
  else this._retire(record);
 }
 async warm(){
  if(this.pending)throw Error('Cannot warm during a decision');
  if(this.closed)throw Error('Watchdog closed');
  const start=performance.now(),previous=this.record;
  const record=await this._ensure();
  if(!record)throw Error('Watchdog closed');
  let timer;
  try{
   await Promise.race([record.readyPromise,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error('Worker startup timeout')),this.startupTimeoutMs);
   })]);
   return {cold:record!==previous,warm_wait_ms:performance.now()-start,...this._metrics(record)};
  }catch(error){this._retire(record);throw error;}
  finally{clearTimeout(timer);}
 }
 _event(d,event){
  if(d.events.length<this.maxEvents)d.events.push(event);
  else d.events_truncated++;
 }
 _candidate(d,update,m,record){
  d.received++;
  const inspection=inspectCandidate(update,{deadlineAt:d.deadlineAt,legal:d.legal,map:d.map});
  d.mapping_ms+=inspection.mapping_ms;
  // A mapper may synchronously deliver a newer public state. The old candidate
  // must not modify the retired decision or its replacement.
  if(this.pending!==d||!this.isCurrent(d.stateRevision))return false;
  this._event(d,{kind:'candidate',stage:update?.stage??null,nodes:update?.nodes??null,
   worker_elapsed_ms:m.worker_elapsed_ms??null,parent_received_ms:inspection.arrival_at-d.startedAt,
   mapping_ms:inspection.mapping_ms,accepted:inspection.accepted,choice:inspection.accepted?inspection.command:null,reason:inspection.reason??null,
   mapped_ms:inspection.mapped_at==null?null:inspection.mapped_at-d.startedAt});
  if(inspection.accepted){
   d.accepted++;d.incumbent={...update,choice:inspection.command,accepted_at:inspection.mapped_at};
   if(d.onIncumbent&&this.pending===d&&this.isCurrent(d.stateRevision)&&performance.now()<d.deadlineAt){
    try{d.onIncumbent({state_revision:d.stateRevision,choice:inspection.command,incumbent:d.incumbent,
     deadline_at:d.deadlineAt,decision_started_at:d.startedAt});}
    catch(error){this._event(d,{kind:'publish_error',error:String(error?.message||error)});}
    if(this.pending!==d||!this.isCurrent(d.stateRevision))return false;
   }
  }else if(inspection.late){d.late++;}
  else {d.rejected++;}
  if(inspection.late||performance.now()>=d.deadlineAt){
   this._finish(d,'timeout',{retire:true});
   return false;
  }
  return true;
 }
 _message(record,m){
  if(record.retired||this.record!==record)return;
  if(m.kind==='ready'){
   record.ready=true;record.readyAt=performance.now();record.workerInitMs=m.worker_init_ms;
   record.resolveReady(record);return;
  }
  const d=this.pending;
  if(!d||d.record!==record||m.id!==d.id)return; // discard stale/cross-generation messages
  if(performance.now()>=d.deadlineAt){
   if(m.kind==='incumbent'||(m.kind==='complete'&&m.final?.actions&&m.final_is_new!==false))d.late++;
   this._event(d,{kind:'late_message',message_kind:m.kind,parent_received_ms:performance.now()-d.startedAt});
   this._finish(d,'timeout',{retire:true});return;
  }
  if(m.kind==='incumbent'){
   this._candidate(d,m.update,m,record);return;
  }
  if(m.kind==='complete'){
   if(m.final?.actions&&m.final_is_new!==false&&!this._candidate(d,m.final,m,record))return;
   d.completion=m.final?{stage:m.final.stage??null,nodes:m.final.nodes??null,complete:m.final.complete??null,reason:m.final.reason??null,error:m.final.error??null}:null;
   this._event(d,{kind:'complete',stage:m.final?.stage??null,nodes:m.final?.nodes??null,worker_elapsed_ms:m.worker_elapsed_ms??null,
    parent_received_ms:performance.now()-d.startedAt});
   // Event bookkeeping can also cross a tight cutoff. Never accept a late
   // completion as proof the worker finished in budget.
   if(performance.now()>=d.deadlineAt)this._finish(d,'timeout',{retire:true});
   else this._finish(d,'complete');
   return;
  }
  if(m.kind==='failed')this._finish(d,'policy_error',{error:m.error,retire:true});
 }
 _dispatch(d,record){
  if(this.pending!==d)return;
  if(performance.now()>=d.deadlineAt){this._finish(d,'timeout',{retire:true});return;}
  d.dispatchedAt=performance.now();
  try{record.worker.postMessage({kind:'run',id:d.id,request:d.request,arm:d.arm,nodeCounter:d.nodeCounter.buffer,options:{
   ...d.options,remainingMsAtDispatch:Math.max(0,d.deadlineAt-performance.now())
  }});}catch(e){this._finish(d,'worker_send_error',{error:String(e?.message||e),retire:true});}
 }
 _finish(d,reason,{retire=false,error}={}){
  if(this.pending!==d)return;
  this.pending=null;clearTimeout(d.timer);
  // Snapshot before requesting termination; this is a lower bound on any
  // work entered after this snapshot but before the worker is really dead.
  // If parent timer delivery was delayed, the explicit lag exposes possible
  // post-deadline work already included in this count. Never infer a zero
  // merely because no incumbent/progress message arrived.
  const nodesObserved=Atomics.load(d.nodeCounter,0),nodeSnapshotAt=performance.now();
  if(retire&&d.record)this._retire(d.record);
  const stale=reason==='stale_state'||reason==='closed'||!this.isCurrent(d.stateRevision);
  const ended=performance.now(),incumbent=stale?null:d.incumbent;
  const fallbackUsed=!stale&&!incumbent;
  d.resolve({choice:stale?null:(incumbent?.choice??d.fallback),incumbent:incumbent??null,
   stale,state_revision:d.stateRevision,current_revision:this.stateRevision,
   reason, completion:d.completion??null,
   nodes_observed_at_cutoff:nodesObserved,node_snapshot_at:nodeSnapshotAt,
   node_snapshot_lag_ms:Math.max(0,nodeSnapshotAt-d.deadlineAt),node_count_lower_bound:retire&&!!d.record,
   fallback_used:fallbackUsed, fallback_reason:fallbackUsed?(reason==='complete'?'no_legal_incumbent':reason):null,
   timed_out:reason==='timeout'||reason==='deadline_already_elapsed',
   accepted:d.accepted,received:d.received,late:d.late,rejected:d.rejected,mapping_ms:d.mapping_ms,
   events:d.events,events_truncated:d.events_truncated,
   decision_started_at:d.startedAt,watchdog_started_at:d.watchdogStartedAt,deadline_at:d.deadlineAt,finished_at:ended,
   elapsed_ms:ended-d.startedAt,watchdog_elapsed_ms:ended-d.watchdogStartedAt,
   dispatch_ms:d.dispatchedAt==null?null:d.dispatchedAt-d.startedAt,
   returned_after_deadline:ended>=d.deadlineAt,deadline_overrun_ms:Math.max(0,ended-d.deadlineAt),
   worker_cold:d.cold,...this._metrics(d.record),
   worker_restarts:Math.max(0,this.workersStarted-1),worker_terminations_requested:this.terminationsRequested,
   termination_requested:retire&&!!d.record,error:error??null});
 }
 isCurrent(revision){
  return !this.closed&&revision===this.stateRevision;
 }
 currentChoice(result){
  // Call immediately before publishing/applying a result. Even an earlier
  // successful decision becomes unusable after a newer public state arrives.
  return result&&!result.stale&&this.isCurrent(result.state_revision)?result.choice:null;
 }
 invalidate(revision=this.stateRevision+1){
  if(!Number.isSafeInteger(revision)||revision<0)throw Error('Public state revision must be a nonnegative safe integer');
  if(revision<=this.stateRevision)return {state_revision:this.stateRevision,cancelled:false,ignored:revision<this.stateRevision};
  this.stateRevision=revision;
  const stale=this.pending;
  if(stale&&stale.stateRevision<revision){
   stale.incumbent=null;
   this._finish(stale,'stale_state',{retire:true});
   return {state_revision:revision,cancelled:true,ignored:false};
  }
  return {state_revision:revision,cancelled:false,ignored:false};
 }
 decide({request,arm,options={},deadlineAt,decisionStartedAt=performance.now(),stateRevision,legal,fallback,map,onIncumbent}){
  if(this.closed)throw Error('Watchdog closed');
  if(stateRevision===undefined){
   if(this.pending)throw Error('Overlapping decisions require an explicit newer public state revision');
   stateRevision=this.stateRevision+1;
  }
  if(!Number.isSafeInteger(stateRevision)||stateRevision<0)throw Error('Public state revision must be a nonnegative safe integer');
  if(!Number.isFinite(deadlineAt)||!Number.isFinite(decisionStartedAt))throw Error('Finite absolute monotonic deadline and start required');
  const legalSet=new Set(legal);
  if(typeof fallback!=='string'||!legalSet.has(fallback))throw Error('Fallback must be prevalidated legal command');
  if(typeof map!=='function')throw Error('Parent legal-command mapper required');
  if(onIncumbent!==undefined&&typeof onIncumbent!=='function')throw Error('Invalid parent incumbent listener');
  const watchdogStartedAt=performance.now();
  if(stateRevision<this.stateRevision)return Promise.resolve({choice:null,incumbent:null,reason:'stale_state',
   stale:true,state_revision:stateRevision,current_revision:this.stateRevision,fallback_used:false,fallback_reason:null,
   timed_out:false,nodes_observed_at_cutoff:0,node_snapshot_at:watchdogStartedAt,node_snapshot_lag_ms:Math.max(0,watchdogStartedAt-deadlineAt),node_count_lower_bound:false,accepted:0,received:0,late:0,rejected:0,mapping_ms:0,events:[],events_truncated:0,
   decision_started_at:decisionStartedAt,watchdog_started_at:watchdogStartedAt,deadline_at:deadlineAt,finished_at:watchdogStartedAt,
   elapsed_ms:watchdogStartedAt-decisionStartedAt,watchdog_elapsed_ms:0,dispatch_ms:null,
   returned_after_deadline:watchdogStartedAt>=deadlineAt,deadline_overrun_ms:Math.max(0,watchdogStartedAt-deadlineAt),
   worker_cold:false,...this._metrics(null),worker_restarts:Math.max(0,this.workersStarted-1),
   worker_terminations_requested:this.terminationsRequested,termination_requested:false,error:null});
  this.invalidate(stateRevision);
  if(this.pending)throw Error('A decision for this same state revision is already active');
  const d={id:++this.nextId,request,arm,options,deadlineAt,stateRevision,startedAt:decisionStartedAt,watchdogStartedAt,
   legal:legalSet,fallback,map,onIncumbent,nodeCounter:new Uint32Array(new SharedArrayBuffer(4)),record:null,cold:false,received:0,accepted:0,late:0,rejected:0,mapping_ms:0,
   incumbent:null,events:[],events_truncated:0,dispatchedAt:null};
  const promise=new Promise(resolve=>{d.resolve=resolve;});
  this.pending=d;
  if(watchdogStartedAt>=deadlineAt){this._finish(d,'deadline_already_elapsed');return promise;}
  const alarm=()=>{
   if(this.pending!==d)return;
   const remaining=d.deadlineAt-performance.now();
   if(remaining>0){d.timer=setTimeout(alarm,Math.max(1,Math.ceil(remaining)));return;}
   this._finish(d,'timeout',{retire:true});
  };
  d.timer=setTimeout(alarm,Math.max(1,Math.ceil(deadlineAt-watchdogStartedAt)));
  const previous=this.record;
  this._ensure(()=>this.pending===d).then(record=>{
   if(!record||this.pending!==d)return;
   d.record=record;d.cold=record!==previous||!record.ready;
   return record.readyPromise.then(()=>this._dispatch(d,record));
  }).catch(error=>{if(this.pending===d)this._finish(d,'worker_start_error',{error:String(error?.message||error),retire:true});});
  return promise;
 }
 async drain(){
  if(this.pending)throw Error('Cannot drain while a decision is active');
  const start=performance.now();
  await this.retiring;
  if(this.retirementError)throw Error(this.retirementError);
  return {retirement_wait_ms:performance.now()-start,worker_terminations_requested:this.terminationsRequested};
 }
 async close(){
  if(this.closed){await this.retiring;if(this.retirementError)throw Error(this.retirementError);return;}
  this.closed=true;
  if(this.pending)this._finish(this.pending,'closed',{retire:true});
  if(this.record)this._retire(this.record);
  await this.retiring;
  if(this.retirementError)throw Error(this.retirementError);
 }
}

module.exports={ClockWatchdog,inspectCandidate};
