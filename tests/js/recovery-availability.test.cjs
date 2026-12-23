'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {StableSlot,StableRoutes}=require('../../tools/recovery_availability_slots.cjs');
const {ClockWatchdog}=require('../../tools/clock_watchdog.cjs');
const workerPath=path.resolve(__dirname,'../fixtures/engine/recovery-availability-worker.cjs');
const options={workerPath,policyModule:workerPath,startupTimeoutMs:8000,closeGraceMs:1000,closeTimeoutMs:5000};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const invoke=(w,revision,ms=2000,request={},arm='recovery-seed',maxChoose=480,onIncumbent)=>w.decide({
 request,arm,stateRevision:revision,deadlineAt:performance.now()+ms,legal:['legal','other'],fallback:'other',map:a=>a[0],
 options:{maxChoose},onIncumbent});
async function waitRecord(slot){for(let i=0;i<100&&!slot.record;i++)await sleep(5);assert.ok(slot.record);return slot.record;}
async function warmOne(slot){
 const x=slot.warm();const record=await waitRecord(slot);record.worker.postMessage({kind:'release-ready'});await x;return record;
}
async function warmRoutes(w){
 const x=w.warm();for(const slot of [w.actor,w.verifier].filter(Boolean)){
  const record=await waitRecord(slot);record.worker.postMessage({kind:'release-ready'});
 }await x;
}
test('real never-dispatched worker survives consecutive cutoffs, unlike stock; canceled inputs never run',async()=>{
 const stable=new StableSlot(options),stock=new ClockWatchdog(options);
 try{
  let a=await invoke(stable,1,90);assert.equal(a.nodes_observed_at_cutoff,0);assert.equal(a.preserved_cold,true);assert.equal(a.input_posted,false);
  const generation=stable.record;
  const received=[];generation.worker.on('message',m=>{if(m.kind==='test-dispatched')received.push(m.id);});
  const b=await invoke(stable,2,90);assert.equal(b.preserved_cold,true);assert.equal(b.worker_generation,a.worker_generation);
  assert.equal(stable.record,generation);assert.equal(stable.terminationsRequested,0);assert.deepEqual(received,[]);
  const p=invoke(stable,3,3000);generation.worker.postMessage({kind:'release-ready'});const c=await p;
  assert.equal(c.choice,'legal');assert.equal(c.nodes_observed_at_cutoff,1);assert.equal(c.worker_generation,a.worker_generation);
  assert.equal(received.length,1);
  const x=await invoke(stock,1,90);assert.equal(x.nodes_observed_at_cutoff,0);assert.equal(x.termination_requested,true);
  await stock.drain();const y=await invoke(stock,2,90);assert.equal(y.termination_requested,true);assert.ok(y.worker_generation>x.worker_generation);
 }finally{await Promise.all([stable.close(),stock.close()]);}
});
test('stale cold decision and manually released readiness cannot post old work',async()=>{
 const w=new StableSlot(options);try{
  const first=invoke(w,1,3000),r=await waitRecord(w);const messages=[];r.worker.on('message',m=>{if(m.kind==='test-dispatched')messages.push(m.id);});
  w.invalidate(2);const stale=await first;assert.equal(stale.stale,true);assert.equal(stale.choice,null);assert.equal(stale.preserved_cold,true);
  const second=invoke(w,2,2000,{},'recovery-seed',480,e=>assert.equal(e.state_revision,2));r.worker.postMessage({kind:'release-ready'});
  const x=await second;assert.equal(x.choice,'legal');assert.equal(messages.length,1);
 }finally{await w.close();}
});
test('running verification retires only verifier; original actor stays ready on next state',async()=>{
 const w=new StableRoutes({policyModule:workerPath,actorOptions:options,verifierOptions:options});
 try{
  await warmRoutes(w);const a0=w.actor.record,v0=w.verifier.record,seed=await invoke(w,1,1500,{},'recovery-seed');
  assert.equal(seed.choice,'legal');
  const r=await invoke(w,1,500,{block:3000,nodes:2},'recovery-verify',479);
  assert.ok(r.input_posted&&r.running_retired&&r.timed_out);assert.equal(r.incumbent,null);
  assert.equal(r.nodes_observed_at_cutoff,2);assert.equal(w.actor.record,a0);assert.notEqual(w.verifier.record,v0);
  const a=await invoke(w,2,1500,{},'recovery-seed');assert.equal(a.choice,'legal');assert.equal(a.worker_generation,seed.worker_generation);
  assert.equal(w.actor.terminationsRequested,0);
 }finally{await w.close();}
});
test('active running stale job is retired and no late callback can replace its newer generation',async()=>{
 const w=new StableSlot(options);try{
  const r=await warmOne(w);let accepted=0;
  const dispatched=new Promise(resolve=>{const f=m=>{if(m.kind==='test-dispatched'){r.worker.off('message',f);resolve();}};r.worker.on('message',f);});
  const p=invoke(w,1,2000,{block:3000},'recovery-seed',480,()=>accepted++);await dispatched;w.invalidate(2);
  const x=await p;assert.equal(x.stale,true);assert.equal(x.choice,null);assert.equal(x.running_retired,true);assert.equal(accepted,0);
  await w.drain();assert.equal(w.record,null);
  const done=invoke(w,2,2000),next=await waitRecord(w);next.worker.postMessage({kind:'release-ready'});assert.equal((await done).choice,'legal');assert.notEqual(next,r);
 }finally{await w.close();}
});
test('route enforces shared native budget and requires accepted seed; setup and shutdown separately verified',async()=>{
 const w=new StableRoutes({policyModule:workerPath,budget:6,actorOptions:options,verifierOptions:options});
 try{
  await warmRoutes(w);const skip=await invoke(w,1,1000,{},'recovery-verify',6);
  assert.equal(skip.reason,'stable verification not eligible');
  const first=await invoke(w,2,1000,{nodes:3},'recovery-seed',6);assert.equal(first.nodes_observed_at_cutoff,3);
  await assert.rejects(invoke(w,2,1000,{nodes:4},'recovery-verify',4),/shared native cap/);
  const v=await invoke(w,2,1000,{nodes:3},'recovery-verify',3);assert.equal(v.nodes_observed_at_cutoff,3);
  const m=w.telemetry(2);assert.equal(m.actor_native_calls+m.verifier_native_calls,6);
 }finally{const c=await w.close();assert.ok(c.actor.verified&&c.verifier.verified);}
});
test('cold close can wait for readiness, while initialization ceiling is finite',async()=>{
 const w=new StableSlot(options);let r;
 try{await invoke(w,1,90);r=w.record;const done=w.close();r.worker.postMessage({kind:'release-ready'});const c=await done;assert.equal(c.waited_cold,true);assert.equal(c.cold_ready,true);assert.ok(c.verified);}
 finally{await w.close();}
 const v=new StableSlot({...options,startupTimeoutMs:250,closeGraceMs:50});
 try{
  const p=await invoke(v,1,70);assert.equal(p.preserved_cold,true);
  await sleep(300);await v.drain();assert.equal(v.record,null);assert.equal(v.setupTimeouts,1);
 }finally{await v.close();}
});
test('actual recovered native actor runs through the stable local bot with no private forecast',async()=>{
 const {owner,sim,ours,step}=require('../../tools/strategy_eval.cjs');
 const {arenaLegal}=require('../../tools/recovery_menu.cjs'),{start}=require('../../tools/recovery_availability_bot.cjs');
 const fs=require('node:fs'),zlib=require('node:zlib');
 const raw=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.resolve(__dirname,'../fixtures/competitive/md-recovery-panel-v1.json.gz'))));
 const row=raw.rosters[0],reg=[ours,row.team];
 const b=new sim.Battle({formatid:owner.format().id,seed:[4,7,21,41],send(){},p1:{name:'A',team:structuredClone(ours)},p2:{name:'B',team:structuredClone(row.team)}});
 let bot;
 try{
  step(b,['team 3614','team 1234']);bot=await start({actor:true,'bot-side':'trainer'});const t=performance.now(),legal=arenaLegal(owner,b,0);
  const c=await bot.choose(b,reg,1,t,legal),r=bot.journal[0];assert.ok(legal.includes(c));assert.ok(r.native_calls<=480);
  assert.equal(r.generic_fallback,false);assert.ok(r.first_valid_ms<3000);assert.equal(r.actor_input_posted,true);
 }finally{await bot?.close();b.destroy();}
});
