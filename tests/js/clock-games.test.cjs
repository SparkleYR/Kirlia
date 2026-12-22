'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {DeadlineForecast,loadFrozenPanel,selectGame,fallbackDecision,decidePractice,warmInput,progressRecord,nodeAccounting,ARMS}=require('../../tools/bench_clock_games.cjs');

test('all five arms and the fixed development readiness probe are independent of chosen holdout row',()=>{
 assert.deepEqual(ARMS,['combined','staged','actor','search-only','independent']);
 const probe=warmInput();
 assert.equal(probe.id,'ignored-development-readiness-probe');
 assert.equal(probe.own_team.length,6);assert.equal(probe.opponent_preview.length,6);
 assert.ok(probe.ledger.pokemon.opponent);
});
test('rejects any panel bytes not matching frozen hash, and unknown pairing',()=>{
 const file=path.join(os.tmpdir(),'not-a-frozen-panel-'+process.pid);
 fs.writeFileSync(file,'{}',{flag:'wx'});
 try{assert.throws(()=>loadFrozenPanel(file,'0'.repeat(64)),/checksum/);}
 finally{fs.unlinkSync(file);}
 const panel={rosters:[{id:'dev',split:'development',lead:'1234',altLead:'3412'}],seeds:[11,12]};
 assert.equal(selectGame(panel,{roster:'dev',split:'development',seed:12}).lead,'3412');
 assert.throws(()=>selectGame(panel,{roster:'dev',split:'holdout',seed:12}),/split/);
 assert.throws(()=>selectGame(panel,{roster:'dev',split:'development',seed:13}),/Seed/);
});
test('fallback is prevalidated and deadline miss is recorded',()=>{
 const start=performance.now()-25,result=fallbackDecision({started:start,deadlineAt:start+1,legal:['move 1','move 2'],reason:'clock:projection'});
 assert.equal(result.choice,'move 1');assert.equal(result.fallback_policy,'first-legal');
 assert.equal(result.clock_expired,true);assert.ok(result.deadline_overrun_ms>0);
 assert.throws(()=>fallbackDecision({started:start,deadlineAt:start,legal:[],reason:'clock'}),/legal fallback/);
});
test('expired forecast deadline never starts subprocess',async()=>{
 const worker=Object.create(DeadlineForecast.prototype);
 worker.pending=null;worker.open=()=>assert.fail('Should not start process');
 await assert.rejects(worker.requestUntil({id:'expired'},performance.now()-1),/deadline-before-adapter/);
});
test('forecast watchdog stops delayed in-flight adapter before next decision',async()=>{
 const worker=Object.create(DeadlineForecast.prototype);
 worker.pending=null;worker.options={adapterTimeout:1000};
 let stops=0,child;
 worker.stop=()=>{stops++;worker.proc=null;};
 worker.open=()=>{worker.proc=child={stdin:{write(){}}};};
 await assert.rejects(worker.requestUntil({id:'late'},performance.now()+20),/adapter-clock/);
 assert.equal(stops,1);assert.equal(worker.pending,null);assert.equal(worker.proc,null);
});
test('practice publication checks actual state token after watchdog promise',async()=>{
 let rev=4;
 const w={decide:async()=>({choice:'move 1',state_revision:4}),currentChoice:r=>r.state_revision===rev?r.choice:null};
 assert.equal((await decidePractice(w,{stateRevision:4})).choice,'move 1');
 rev=5;
 const stale=await decidePractice(w,{stateRevision:4});assert.equal(stale.choice,null);assert.equal(stale.stale,true);
});

test('partial progress records exclude forecasts, commands, private errors and incumbent action descriptors',()=>{
 const row=progressRecord({turn:3,stage:'actor',first_valid_ms:11,total_ms:50,choice:'private command',
  request:{hidden:'secret'},incumbent:{actions:['private action']},error:'/private/path',
  underlying_error:'/private/path',fallback:'/private/failure'},'practice');
 assert.deepEqual(row,{record_kind:'decision',side:'practice',turn:3,stage:'actor',total_ms:50,
  first_valid_ms:11,fallback:'other_failure',error:true});
});

test('shared cutoff counter includes interrupted stage cost, defender reports incumbent only',()=>{
 const r={dispatch_ms:25,timed_out:true,incumbent:{nodes:100},nodes_observed_at_cutoff:830};
 assert.deepEqual(nodeAccounting(r,'staged'),{nodes:830,last_incumbent_nodes:100,nodes_observed_at_cutoff:830,
  nodes_cost_semantics:'shared_choose_counter_at_parent_cutoff',nodes_lower_bound:true});
 assert.equal(nodeAccounting(r,'defensive').nodes,100);
 assert.equal(nodeAccounting(r,'defensive').nodes_observed_at_cutoff,null);
 assert.equal(nodeAccounting({dispatch_ms:null},'staged').nodes,0);
 assert.equal(nodeAccounting({dispatch_ms:1},'defensive').nodes,null);
});
