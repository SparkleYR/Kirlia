'use strict';
const {parentPort}=require('node:worker_threads'),{performance}=require('node:perf_hooks');
const {sim}=require('../../tools/strategy_eval.cjs'),{load,decide}=require('../../tools/oracle_teacher_v2.cjs');
const native=sim.Battle.prototype.choose;
parentPort.on('message',x=>{
 let b;const cnt=new Int32Array(x.buffer);try{
  b=load(x.bytes,x.seed);sim.Battle.prototype.choose=function(...a){Atomics.add(cnt,0,1);return native.apply(this,a);};
  const r=decide(b,x.i,x.legal,x);
  if(r.native_calls!==Atomics.load(cnt,0))throw Error('Unaccounted native choices');
  parentPort.postMessage({r,id:x.id}); 
 }catch(e){parentPort.postMessage({error:e.stack,id:x.id});}finally{sim.Battle.prototype.choose=native;b?.destroy();}
});parentPort.postMessage({warm:true});
