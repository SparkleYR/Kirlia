'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {fixtures,rates,utility}=require('../../tools/audit_pruning.cjs');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs');
const {createPosition}=require('../../src/python/kirlia/simulator/live-model.cjs');
test('continuation oracle explicitly bounds censored outcomes',()=>{
  assert.deepEqual(rates([1,0,.5,null]),{n:4,censored:1,wins:1,losses:1,draws:1,lower:.375,upper:.625});
  assert.deepEqual(utility({x:[1,1],y:[0,null]}),{lower:.25,upper:.625});
});
test('pruning fixtures have distinct IDs and fit the exhaustive matrix budget',()=>{
  const md='gen9championsvgc2026regmd';
  const owner=new Simulator('out/engine/md/upstream',md);
  assert.equal(new Set(fixtures.map(f=>f.id)).size,3);
  for(const f of fixtures){
    const b=createPosition(owner,f.scenario,f.ledger);
    try{
      const legal=[0,1].map(s=>owner.legal(b,s));
      assert.ok(legal[0].length>1 && legal[1].length>1);
      assert.ok(legal[0].length*legal[1].length<=700);
    }finally{b.destroy();}
  }
});
