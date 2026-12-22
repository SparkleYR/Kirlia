'use strict';
// Offline worker-only entry point. The parent, not this thread's clock,
// decides which candidate arrived and mapped in time.
const {parentPort,workerData}=require('node:worker_threads');
const {performance}=require('node:perf_hooks');
if(!parentPort)throw Error('clock_worker.cjs must run inside a worker thread');
const startup=performance.now();
const policy=require(workerData.policyModule);
if(typeof policy.runPolicy!=='function')throw Error('Clock policy must export synchronous runPolicy(request, arm, emit, options)');
parentPort.postMessage({kind:'ready',worker_init_ms:performance.now()-startup});
parentPort.on('message',job=>{
 if(job.kind!=='run')return;
 const start=performance.now();
 let last=null,lastSignature=null;
 const signature=update=>update?.actions?JSON.stringify([update.stage,update.actions]):null;
 const emit=update=>{
  if(!update||typeof update!=='object')throw Error('Policy update must be an object');
  last=update;lastSignature=signature(update);
  parentPort.postMessage({kind:'incumbent',id:job.id,update,worker_elapsed_ms:performance.now()-start});
 };
 try{
  // The callback is created inside this worker, never structured-cloned.
  // Each decision gets its own buffer, including canceled generations.
  if(!(job.nodeCounter instanceof SharedArrayBuffer)||job.nodeCounter.byteLength!==4)
   throw Error('Missing per-decision atomic choose counter');
  const count=new Uint32Array(job.nodeCounter);
  const result=policy.runPolicy(job.request,job.arm,emit,{...job.options,onNode:()=>Atomics.add(count,0,1)});
  if(result&&typeof result.then==='function')throw Error('Clock policy must be synchronous');
  // A returned final object can be a useful incumbent even when the policy
  // did not emit it. Do not send the exact same object twice.
  const final=result===last?null:result;
  const final_is_new=!!final?.actions&&signature(final)!==lastSignature;
  parentPort.postMessage({kind:'complete',id:job.id,final,final_is_new,worker_elapsed_ms:performance.now()-start});
 }catch(error){
  parentPort.postMessage({kind:'failed',id:job.id,error:String(error?.message||error),worker_elapsed_ms:performance.now()-start});
 }
});
