'use strict';
// Real Worker protocol with manually controlled readiness, not simulated wall
// time. Test holds initialization until explicitly released by the parent.
const {parentPort}=require('node:worker_threads');
const {performance}=require('node:perf_hooks');
let ready=false;
parentPort.on('message',m=>{
 if(m.kind==='release-ready'){if(!ready){ready=true;parentPort.postMessage({kind:'ready',worker_init_ms:0});}return;}
 if(m.kind!=='run')return;
 parentPort.postMessage({kind:'test-dispatched',id:m.id});
 if(!ready)throw Error('Request received before readiness');
 const buf=new Uint32Array(m.nodeCounter),req=m.request||{},t=performance.now();
 for(let i=0;i<(req.nodes||1);i++){
  if(i>=m.options.maxChoose)throw Error('Test policy exceeded shared cap');
  Atomics.add(buf,0,1);
 }
 if(req.block)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,req.block);
 const update={actions:[req.choice||'legal'],stage:'test',nodes:Atomics.load(buf,0),complete:true};
 parentPort.postMessage({kind:'incumbent',id:m.id,update,worker_elapsed_ms:performance.now()-t});
 parentPort.postMessage({kind:'complete',id:m.id,final:null,final_is_new:false,worker_elapsed_ms:performance.now()-t});
});
