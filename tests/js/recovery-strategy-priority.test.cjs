'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {cases}=require('../../tools/priority_v3_trial.cjs');
const {make}=require('../../tools/endgame_guidance.cjs');
const {owner}=require('../../tools/strategy_eval.cjs');
const {CONTRACT,opportunities,screen}=require('../../tools/recovery_strategy_priority.cjs');

test('native opportunity requires target HP, priority availability, terrain, and no priority immunity',()=>{
 for(const [i,positive] of [[0,true],[2,false],[6,false],[7,false]])for(const seat of [1,2]){
  const b=make(cases[i],seat);
  try{assert.equal(opportunities(b,seat-1).length>0,positive,cases[i].id);}finally{b.destroy();}
 }
});

test('optional candidate never evicts baseline rows or publishes incomplete extra comparison',()=>{
 const b=make(cases[0],1);
 try{
  const base=screen(b,0,'base'),ext=screen(b,0,'priority');
  assert.deepEqual(base.rows,ext.rows);assert.deepEqual(base.cols,ext.cols);
  assert.ok(ext.calls<=CONTRACT.transitionCap);assert.ok(base.calls<=CONTRACT.transitionCap);
  assert.ok(owner.legal(b,0).includes(base.choice));assert.ok(owner.legal(b,0).includes(ext.choice));
  if(!ext.extraComplete)assert.ok(ext.rows.includes(ext.choice));
 }finally{b.destroy();}
});
