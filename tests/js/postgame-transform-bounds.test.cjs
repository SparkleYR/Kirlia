'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {Simulator} = require('../../src/python/kirlia/simulator/bridge.cjs');
const {compare} = require('../../tools/postgame_transform_bounds.cjs');
const owner = new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');
const world = {own:[{species:'rillaboom',moves:['woodhammer','protect'],ability:'Grassy Surge'}],
  opponent:[{species:'froslass',moves:['blizzard'],item:'Froslassite',ability:'Snow Cloak'}], allow_mega:{opponent:true}};
test('conditional hit checks the transformed defender and snow; never labels an actual KO', () => {
  const req={scenarios:[world,{...world,allow_mega:{opponent:false}}],ledger:{turn:1},query:['rillaboom','woodhammer','froslass']};
  const r=compare(owner,req);
  assert.equal(r.worlds[0].status,'paired');
  assert.equal(r.worlds[0].before.form,'froslass');
  assert.equal(r.worlds[0].after.form,'froslassmega');
  assert.equal(r.worlds[0].after.weather,'snowscape');
  assert.ok(r.worlds[0].before.min>r.worlds[0].after.max);
  assert.equal(r.worlds[1].status,'no_supported_legal_transform');
  assert.equal(r.worlds[1].after,undefined);
  assert.equal(world.opponent[0].species,'froslass');
});
test('unknown moves and guards have no comparable damage rolls',()=>{
  for(const [move,status] of [['earthquake','not_represented'],['protect','no_supported_legal_transform']]){
    const x=compare(owner,{scenarios:[world],ledger:{turn:1},query:['rillaboom',move,'froslass']}).worlds[0];
    assert.equal(x.status,status);
    assert.equal(x.before,undefined);assert.equal(x.after,undefined);
  }
});
