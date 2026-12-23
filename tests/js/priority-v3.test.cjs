'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {owner}=require('../../tools/strategy_eval.cjs');
const {make}=require('../../tools/endgame_guidance.cjs');
const {position}=require('../../tools/endgame_guidance_fixtures.cjs');
const {cases}=require('../../tools/priority_v3_trial.cjs');
const {proposal,portfolio,details,priority}=require('../../tools/priority_v3_policy.cjs');
const {usable}=require('../../tools/practice_reply_search.cjs');

test('priority allocation is a legal target-specific proposal; no unsupported Glide, immunity or Armor Tail priority',()=>{
 for(const [i,positive] of [[0,true],[2,false],[6,false],[7,false]]){
  const f=cases[i],b=make(f,1);
  try{
   const {scenario}=position(owner,f,1),allowed=new Set(usable(b,0,scenario)),choices=proposal(b,allowed);
   assert.ok(choices.every(c=>allowed.has(c)));assert.equal(choices.length>0,positive,f.id);
   if(positive){
    const a=details(b,0,choices[0]);assert.equal(a[0].move,'grassyglide');assert.equal(a[0].target,'froslassmega');
    assert.notEqual(a[1].target,a[0].target);
    assert.equal(priority(b,b.p1.active[1],b.dex.moves.get('fakeout'),b.p2.active[0]),false);
   }
  }finally{b.destroy();}
 }
});
test('counter-replies remain capped, distinguish fresh flinch and weakest slot guard+attack',()=>{
 for(const [i,fresh] of [[0,true],[1,false]]){
  const f=cases[i],b=make(f,1);try{
   const {scenario}=position(owner,f,1),rows=portfolio(b,scenario);
   assert.ok(rows.length>0&&rows.length<=5);
   const rs=rows.map(c=>details(b,1,c));
   assert.equal(rs.some(a=>a.some(x=>x.move==='fakeout'&&x.target==='rillaboom')),fresh);
   assert.ok(rs.some(a=>a.some(x=>x.move==='protect'&&x.actor==='froslassmega')&&a.some(x=>x.move&&b.dex.moves.get(x.move).category!=='Status')));
  }finally{b.destroy();}
 }
});
test('budget shared with the lean incumbent; interrupted verification never publishes a partial allocation',()=>{
 const {runPolicy}=require('../../tools/priority_v3_policy.cjs'),baseline=require('../../tools/practice_lean_reply_search.cjs');
 const {scenario,ledger}=position(owner,cases[0],1),req={joint:true,depth:1,ledger,scenarios:[scenario]};
 const base=baseline.runPolicy(req,'staged',()=>{},{maxChoose:480});
 assert.equal(base.stage,'refined');
 // Root setup consumes choices too. Allow one extra choice, but not a full matrix.
 const cap=base.nodes+1,accepted=[],opts={maxChoose:cap,onNode:()=>{opts.count++;},count:0};
 const r=runPolicy(req,'staged',x=>accepted.push(x.stage),opts);
 assert.equal(r.nodes,opts.count);assert.ok(r.nodes<=cap);assert.equal(r.reason,'budget');
 assert.ok(!accepted.includes('allocation'));assert.deepEqual(r.actions,base.actions);
});
