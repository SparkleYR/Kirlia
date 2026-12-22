'use strict';
// A deliberately perturbed laboratory timing counterexample, not proof about the
// historical game. All five boards are locally constructed late-turn fixtures.
const {performance}=require('node:perf_hooks'), fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PhaseWatchdog}=require('./phase_practice_watchdog.cjs');
const {owner,realCommand}=require('./strategy_eval.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const scenario={own:[{species:'rillaboom',moves:['grassyglide','protect']}],opponent:[{species:'milotic',moves:['scald','recover']}]};
async function run(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'offline-phase-control-')),file=path.join(dir,'delay.cjs');
 const mod=JSON.stringify(require.resolve('./phase_practice_policy.cjs'));
 // A known post-dispatch, pre-world scheduling delay, isolated from the production policy.
 fs.writeFileSync(file,`const policy=require(${mod}); exports.runPolicy=(req,arm,emit,opts)=>{
 if(opts.inject){Atomics.store(new Int32Array(opts.phaseBuffer),0,Math.max(1,Math.round((performance.now()-opts.decisionStart)*1000)));Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,opts.inject);}
 return policy.runPolicy(req,arm,emit,opts);};`);
 const w=new PhaseWatchdog({profile:'lean',policyModule:file}),out=[];
 try{for(let i=0;i<6;i++){
 const ledger={turn:6+i,pokemon:{own:{rillaboom:{hp:.12,active_turns:2}},opponent:{milotic:{hp:.41,active_turns:1}}}};
 const b=createPosition(owner,scenario,ledger),id=i<5?'injected_worker_stall':'unperturbed';
 try{await w.drain();await w.warm();w.invalidate(i);const legal=owner.legal(b,0),start=performance.now();
 const r=await w.decide({request:{scenarios:[scenario,scenario,scenario],ledger,joint:true,depth:1},arm:'staged',
 options:{maxChoose:8192,inject:i<5?6000:0},legal,fallback:legal[0],map:a=>realCommand(b.p1,a),stateRevision:i,decisionStartedAt:start,deadlineAt:start+5000});
 out.push({id,turn:ledger.turn,deadline:5000,fallback:r.fallback_used,legal:legal.includes(r.choice),nodes:r.nodes_observed_at_cutoff,reason:r.reason,dispatch_ms:r.dispatch_ms,elapsed_ms:r.elapsed_ms,phases:r.phase_snapshot});
 }finally{b.destroy();}
 }}finally{await w.close();fs.rmSync(dir,{recursive:true,force:true});}
 return out;
}
module.exports={run};if(require.main===module)run().then(rows=>console.log(JSON.stringify(rows))).catch(e=>{console.error(e);process.exitCode=1});
