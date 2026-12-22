'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {PhaseWatchdog,PHASES}=require('../../tools/phase_practice_watchdog.cjs');
const {telemetry}=require('../../tools/phase_practice_telemetry.cjs');
const {owner,realCommand}=require('../../tools/strategy_eval.cjs');
const {createPosition}=require('../../src/python/kirlia/simulator/live-model.cjs');

const fixture=`
const {performance}=require('node:perf_hooks');
const pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
pause(500);
exports.runPolicy=(request,arm,emit,opts)=>{
 const v=new Int32Array(opts.phaseBuffer),mark=i=>Atomics.store(v,i*2,Math.max(1,Math.round((performance.now()-opts.decisionStart)*1000)));
 mark(0);mark(1);
 if(arm==='pre-native-block'){pause(1000);return null;}
 if(arm==='reject'){mark(12);emit({actions:[{key:'not legal'}],stage:'actor'});return null;}
 mark(2);mark(11);opts.onNode();mark(12);
 emit({actions:[{key:'usable'}],stage:'actor',nodes:1});return null;
};
`;
function args(arm,ms){
 const started=performance.now();return {request:{},arm,options:{maxChoose:8192},legal:['safe','usable'],fallback:'safe',map:a=>a[0].key,decisionStartedAt:started,deadlineAt:started+ms};
}
test('distinguish cold-start expiry, pre-native stall and mapped rejection; retirement then warmup restores availability',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'phase-test-')),mod=path.join(dir,'controlled.cjs');
 fs.writeFileSync(mod,fixture);const w=new PhaseWatchdog({policyModule:mod});
 try{
  const cold=await w.decide(args('ok',50));
  assert.equal(cold.choice,'safe');assert.equal(cold.nodes_observed_at_cutoff,0);assert.equal(cold.dispatch_ms,null);
  assert.equal(cold.phase_snapshot.worker_phases.worker_enter,null);
  await w.drain();await w.warm(); // explicit retirement and fresh warmup, not part of prior deadline.
  const stall=await w.decide(args('pre-native-block',300));
  assert.equal(stall.choice,'safe');assert.equal(stall.nodes_observed_at_cutoff,0);assert.ok(stall.dispatch_ms!==null);
  assert.ok(stall.phase_snapshot.worker_phases.world_build_start);assert.equal(stall.phase_snapshot.worker_phases.world_build_end,null);
  await w.drain();await w.warm();
  const reject=await w.decide(args('reject',2000));
  assert.equal(reject.nodes_observed_at_cutoff,0);assert.equal(reject.choice,'safe');assert.equal(reject.rejected,1);
  assert.equal(reject.events.find(e=>e.kind==='candidate').reason,'not_legal');
  assert.ok(reject.phase_snapshot.worker_phases.first_progress);
  const success=await w.decide(args('ok',2000));
  assert.equal(success.choice,'usable');assert.equal(success.nodes_observed_at_cutoff,1);
  assert.ok(success.phase_snapshot.worker_phases.first_native_call);
 }finally{await w.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('real late-game public-view independent and lean policy expose native work',async()=>{
 const scenario={own:[{species:'rillaboom',moves:['woodhammer','protect']}],opponent:[{species:'milotic',moves:['scald','protect']}],allow_mega:{own:false,opponent:false}};
 const ledger={turn:9,pokemon:{own:{rillaboom:{hp:.12,active_turns:2}},opponent:{milotic:{hp:.4,active_turns:2}}}};
 const b=createPosition(owner,scenario,ledger);
 try{for(const [arm,profile] of [['independent','stock'],['staged','lean']]){
  const w=new PhaseWatchdog({profile});
  try{
   await w.warm();
   const start=performance.now(),legal=owner.legal(b,0),r=await w.decide({request:arm==='independent'?{scenario,ledger}:{scenarios:[scenario],ledger,joint:true,depth:1},arm,
    options:{maxChoose:8192},legal,fallback:legal[0],map:a=>realCommand(b.p1,a),decisionStartedAt:start,deadlineAt:start+15000});
   assert.ok(r.accepted>0);assert.ok(legal.includes(r.choice));assert.ok(r.nodes_observed_at_cutoff>0);
   assert.ok(r.phase_snapshot.worker_phases.world_build_start);assert.ok(r.phase_snapshot.worker_phases.first_native_call);
  }finally{await w.close();}
 }}finally{b.destroy();}
});

test('sanitized telemetry drops commands, raw errors and absolute timestamps',()=>{
 const input={turn:9,decision_id:'private-id',reason:'unexpected raw error',error:'private error',choice:'private command',
  public_log_ms:1,legality_ms:2,view_ms:3,decision_started_at:100000,deadline_at:105000,finished_at:100300,total_ms:300,
  events:[{kind:'candidate',stage:'actor',choice:'private command',reason:'not_legal',mapped_ms:90,error:'private error'}]};
 const row=telemetry(input,{adapterRetirement:3,workerRetirement:{retirement_wait_ms:4},returnAt:100300,retiredAt:100307});
 assert.equal(row.reason,'other');assert.equal(row.return_ms,300);assert.equal(row.cutoff_ms,5000);
 assert.equal(row.projection_end_ms,6);assert.equal(row.events[0].reason,'not_legal');
 assert.ok(!JSON.stringify(row).includes('private'));
});
