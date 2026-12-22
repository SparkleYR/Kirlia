'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {practiceForecast}=require('../../tools/practice_match.cjs');
const {owner,sim,dex,ours,step}=require('../../tools/strategy_eval.cjs');
const {buildView}=require('../../tools/bench_public_view.cjs');
const {extractChannelMessages}=require('../../out/engine/md/upstream/dist/sim/battle.js');
const row=require('../fixtures/competitive/md-clock-holdout-v1.json').rosters.find(r=>r.id==='defensive-clock-2');
test('real practice forecast boundary: repair is applied before model invocation, not just after outcome',async()=>{
 const b=new sim.Battle({formatid:owner.format().id,seed:[1,2,3,4],send(){},
  p1:{name:'Reference',team:structuredClone(row.team)},p2:{name:'Practice',team:structuredClone(ours)}});
 try{
  step(b,['team '+row.lead,'team 3614']);
  const log=extractChannelMessages(b.log.join('\n'),[0])[0],ids=row.team.map(m=>sim.toID(m.species));
  const sample={...buildView(dex,b.p2,ids,log),own_team:ours,opponent_preview:ids};
  assert.deepEqual(sample.ledger.field.terrain.remaining,[5,8]);
  let receipt;
  const forecast={modelId:'test',async requestUntil(input,deadline){
   assert.equal(deadline,7);assert.deepEqual(input.ledger.field.terrain.remaining,[5,5]);
   assert.equal(input.ledger.turn,1);assert.deepEqual(input.opponent_preview,ids);
   assert.equal(input.opponent_team,undefined);return {model_id:this.modelId,status:'scenarios_only',request:{scenarios:[input.scenario]}};
  }};
  const r=await practiceForecast(forecast,b,1,x=>{receipt=x}).requestUntil(sample,7);
  assert.equal(r.status,'scenarios_only');assert.deepEqual(receipt.terrain,[5,5]);assert.equal(receipt.modeled_worlds,1);
  assert.deepEqual(sample.ledger.field.terrain.remaining,[5,8]);
 }finally{b.destroy();}
});
