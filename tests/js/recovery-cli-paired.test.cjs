'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {plan,args,key,decisionRows,compactJournal,ARMS,ROLES,SEEDS}=require('../../tools/recovery_cli_paired.cjs');
test('sealed actual arena grid has every named core, both seeds, both controller roles and all arms',()=>{
 const cells=plan();assert.equal(cells.length,144);assert.equal(new Set(cells.map(key)).size,144);assert.equal(new Set(cells.map(c=>c.roster)).size,12);
 for(const id of new Set(cells.map(c=>c.roster)))for(const s of SEEDS){const rows=cells.filter(c=>c.roster===id&&c.seed===s);assert.equal(rows.length,6);assert.equal(new Set(rows.map(r=>r.bring)).size,1);}
 for(const a of ARMS)for(const role of ROLES)assert.equal(cells.filter(c=>c.arm===a&&c.role===role).length,24);
 const r=cells[0],s=cells.find(c=>c.roster===r.roster&&c.seed===r.seed&&c.arm==='public-rule'&&c.role==='opponent');
 assert.deepEqual(args({...r,arm:'public-rule'},'models','db','save'),args(s,'models','db','save'));
});
test('actual CLI options choose shipped actor paths, rule arm never requests hidden assets',()=>{
 const seed=plan().find(c=>c.arm==='public-actor'),refine=plan().find(c=>c.arm==='actor-first');
 assert.deepEqual(args(seed,'m','d','s').slice(-3),['--actor','--bot-side',seed.role]);
 assert.deepEqual(args(refine,'m','d','s').slice(-7),['--actor-first','--bot-side',refine.role,'--models','m','--database','d']);
 assert.ok(!args({...seed,arm:'public-rule'},'m','d','s').includes('--actor'));
});
function fixture(){
 const c=plan().find(x=>x.arm==='actor-first'&&x.role==='trainer'),journal={revision:1,turn:1,decision_budget_ms:3000,native_ceiling:480,native_calls:0,first_valid_ms:null,final_ms:3001,generic_fallback:true,fallback_kind:'public-rule',expired:true,actor_dispatched:false,verifier_dispatched:null,reason:'actor unavailable',phase_ms:{legal_menu:3}};
 const record={steps:[{phase:['teampreview','teampreview'],commands:['team 1234','team 1256']},{phase:['move','move'],commands:['move 1 1, pass','move 2 1, pass']},{phase:['','switch'],commands:[null,'switch 3, pass']}],offline_policy:{side:'trainer',controller:'actor-first',setup:{total_ms:2,forecast_ms:1,actor:{cold:true}},decisions:[journal]}};
 return {c,record,journal};
}
test('actor fallback and zero-dispatch retained, rule and arena-postvalidation timing explicitly unavailable',()=>{
 const {c,record}=fixture(),out=decisionRows(record,c);assert.equal(out.validated_requests,5);assert.equal(out.decisions.length,1);assert.equal(out.reference_decisions.length,1);
 assert.equal(out.decisions[0].generic_fallback,true);assert.equal(out.decisions[0].actor_dispatched,false);assert.equal(out.decisions[0].first_valid_ms,null);assert.equal(out.decisions[0].final_ms,3001);assert.equal(out.decisions[0].arena_return_ms,null);
 assert.equal(out.reference_decisions[0].first_valid_ms,null);assert.equal(out.reference_decisions[0].final_ms,null);assert.equal(out.reference_decisions[0].expired,null);
});
test('unavailable, duplicated, wrong-seat or over-budget actor journals cannot masquerade as complete',()=>{
 for(const mutation of [r=>r.offline_policy.decisions.pop(),r=>r.offline_policy.decisions.push(r.offline_policy.decisions[0]),r=>r.offline_policy.side='opponent',r=>r.offline_policy.decisions[0].native_calls=481,r=>{const d=r.offline_policy.decisions[0];d.first_valid_ms=3000;d.generic_fallback=false;d.fallback_kind=null;},r=>r.offline_policy.decisions[0].revision=2]){
  const {c,record}=fixture();mutation(record);assert.throws(()=>decisionRows(record,c));
 }
 assert.notEqual(compactJournal({reason:'/private/location/secret'}).reason,'/private/location/secret');
});
