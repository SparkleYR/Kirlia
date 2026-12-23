'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {plan,arms}=require('../../tools/random_v3_ablation.cjs');
const {runPolicy}=require('../../tools/random_v3_policy.cjs');
const manual=require('../../src/python/kirlia/simulator/manual-policy.cjs');
test('neural ablation has matched seat-seed orders and no incomplete arm rotation',()=>{
 for(let i=0;i<4;i++){
  const p=plan(i);assert.equal(p.length,16);
  for(const s of new Set(p.map(v=>v.seed)))for(const seat of [1,2]){
   const group=p.filter(v=>v.seed===s&&v.seat===seat);
   assert.deepEqual(new Set(group.map(v=>v.arm)),new Set(arms));assert.equal(new Set(group.map(v=>v.foeOrder)).size,1);
  }
 }
});
test('search-only does not call the neural ranker and restores the original on exit',()=>{
 const orig=manual.actionWeights;manual.actionWeights=()=>{throw Error('neural call');};
 const req={joint:true,depth:1,ledger:{turn:1,pokemon:{}},scenarios:[{own:[{species:'rillaboom',moves:['grassyglide','protect']}],opponent:[{species:'milotic',moves:['scald','protect']}]}]};
 try {
  const rows=[];runPolicy(req,'lean-search',u=>rows.push(u),{maxChoose:480});
  assert.ok(rows.length);assert.equal(rows[0].stage,'heuristic');assert.equal(rows[0].policy,false);
  assert.throws(()=>manual.actionWeights(),/neural call/);
 }finally{manual.actionWeights=orig;}
});
