'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {check}=require('../../tools/speed_risk_controls.cjs');
const out=check();
test('strict dynamic speed controls agree across both native seats and endpoints',()=>{
 for(const k of ['rain','sun','snow','unburden'])for(const r of out[k]){
  assert.ok(r.a.before[1]<r.a.before[0],k);assert.ok(r.b.before[1]>r.b.before[0],k);
  assert.equal(r.b.actions[0][0].slice(0,3),r.seat===1?'p2a':'p1a');
 }
 for(const r of out.scarf){assert.ok(r.a.before[1]>r.a.before[0]);assert.ok(r.b.before[1]<r.b.before[0]);}
 for(const r of out.tailwind){assert.equal(r.a.before[1],r.endpoint===0?154:308);assert.equal(r.b.before[1],308);}
 for(const r of out.quickfeet){assert.deepEqual(r.a.before,[169,300]);assert.deepEqual(r.b.before,[169,200]);}
});
test('faster ordering can remove the slower actor altogether, paralysis can still deny Quick Feet',()=>{
 for(const r of out.snow){assert.equal(r.b.actions.length,1);assert.equal(r.b.actions[0][1],'Icicle Crash');}
 // Quick Feet speed boost is real, but an attributed action order is not
 // evidence of exact hidden item: paralysis may prevent attempted attacks.
 assert.ok(out.quickfeet.some(r=>r.a.actions.every(a=>a[1]!=='Thunderbolt')));
});
test('an observed inactive Scarf does not modify native speed',()=>{
 const {native,cases}=require('../../tools/speed_risk_controls.cjs');
 for(const seat of [1,2])assert.deepEqual(native(cases.scarf[0],{pokemon:{item_active:false}},seat).before,[169,154]);
});
