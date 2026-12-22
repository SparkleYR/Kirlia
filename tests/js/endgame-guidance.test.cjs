'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixtures}=require('../../tools/endgame_guidance_fixtures.cjs');
const {make,portfolio,select,cfg,rollout}=require('../../tools/endgame_guidance.cjs');
const {owner}=require('../../tools/strategy_eval.cjs');
test('all synthetic stress cases are legal and reached forced replacement has two actual choices in both seats',()=>{
 for(const f of fixtures)for(const seat of cfg.seats){
  const b=make(f,seat);
  try{
   assert.ok(portfolio(b,seat-1,cfg.guidanceRows,true).every(c=>owner.legal(b,seat-1).includes(c)));
   if(f.id==='forced-replacement'){
    assert.equal(b.sides[seat-1].requestState,'switch');assert.equal(owner.legal(b,seat-1).length,2);
    assert.equal(b.sides[2-seat].requestState,'');
    const r=rollout(b,seat-1,owner.legal(b,seat-1)[0],null,cfg.held[0],2,'heuristic');
    assert.ok(r.replacements>=1);
   }
   if(f.id==='wind-expiry')assert.equal(b.sides[seat-1].sideConditions.tailwind.duration,1);
   if(f.id==='room-expiry')assert.equal(b.field.pseudoWeather.trickroom.duration,1);
   if(f.id==='recovery-pp')assert.equal(b.sides[seat-1].active[0].moveSlots.find(m=>m.id==='recover').pp,2);
   if(f.id==='repeated-protect')assert.equal(b.sides[seat-1].active[1].volatiles.stall.counter,3);
  }finally{b.destroy()}
 }
});
test('expired cooperative clock never accepts an unfinished sweep',()=>{
 const b=make(fixtures[0],1);
 try{const r=select(b,0,true,(()=>{let i=0;return()=>i+=cfg.deadline+1})());assert.equal(r.valid,false);assert.equal(r.cutoff,true);assert.equal(r.nodes,0)}finally{b.destroy()}
});
test('train seeds remain disjoint from held seeds',()=>{
 assert.ok(Math.max(...cfg.train)+cfg.cap*37<Math.min(...cfg.held));
});
