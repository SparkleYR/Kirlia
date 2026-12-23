'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {plan,key,compact,validateJournal}=require('../../tools/recovery_availability_trial.cjs');
test('availability grid preserves 48 matched cells, roles, bring and first attempt order',()=>{
 const p=plan();assert.equal(p.length,48);assert.equal(new Set(p.map(key)).size,48);
 for(let i=0;i<p.length;i+=2){const a=p[i],b=p[i+1];assert.notEqual(a.arm,b.arm);assert.equal(a.roster,b.roster);assert.equal(a.seed,b.seed);assert.equal(a.role,b.role);assert.equal(a.bring,b.bring);}
});
test('compact telemetry keeps route counters, drops arbitrary path and command fields',()=>{
 assert.deepEqual(compact({actor_input_posted:true,actor_native_calls:2,actor_close:{verified:true,cold_wait_ms:0},file:'/private/x',command:'move 2',phase_ms:{public:1}}),{actor_input_posted:true,actor_native_calls:2,actor_close:{verified:true,cold_wait_ms:0},phase_ms:{public:1}});
});
test('publication and retirement ledger rejects invalid or missing decisions',()=>{
 const c={role:'trainer',arm:'stable'},d={revision:1,decision_budget_ms:3000,native_ceiling:480,native_calls:2,actor_native_calls:2,verifier_native_calls:0,first_valid_ms:1,final_ms:2,generic_fallback:false};
 const r={steps:[{phase:['teampreview','teampreview'],commands:['team 1234','team 1256']},{phase:['move','move'],commands:['move 1','move 1']}],offline_policy:{controller:'actor-first',side:'trainer',decisions:[d]}};
 const s={close_verified:true,actor_close:{verified:true},verifier_close:{verified:true}};
 assert.equal(validateJournal(r,c,s).length,1);
 assert.throws(()=>validateJournal(r,c,{...s,close_verified:false}),/retirement/);
 d.first_valid_ms=3000;d.final_ms=3001;assert.throws(()=>validateJournal(r,c,s),/integrity/);
 d.first_valid_ms=1;d.native_calls=3;assert.throws(()=>validateJournal(r,c,s),/ledger/);
 r.offline_policy.decisions=[];assert.throws(()=>validateJournal(r,c,s),/Incomplete/);
});
