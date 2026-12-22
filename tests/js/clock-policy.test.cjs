'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runPolicy}=require('../../tools/clock_policy.cjs');
const {owner,sim,realCommand}=require('../../tools/strategy_eval.cjs');
const {createPosition}=require('../../src/python/kirlia/simulator/live-model.cjs');
const mon=(species,moves,ability)=>({species,moves,ability});
function fixture(){
 const first={own:[mon('garchomp',['dragonclaw','protect','earthquake'],'roughskin')],
  opponent:[mon('heatran',['earthpower','protect','heatwave'],'flashfire')],known_four:{own:true,opponent:true},
  allow_mega:{own:false,opponent:false},use_actor:true};
 const second=structuredClone(first);
 second.own[0].moves.reverse();second.opponent[0].moves.reverse();
 return {joint:true,depth:1,ledger:{turn:3,pokemon:{own:{garchomp:{hp:.7,active_turns:2}},opponent:{heatran:{hp:.5,active_turns:2}}}},
  scenarios:[first,second]};
}
function assertLegal(req,actions){
 for(const [i,scenario] of req.scenarios.entries()){
  const b=createPosition(owner,scenario,req.ledger,i);
  try{assert.ok(owner.legal(b,0).includes(realCommand(b.p1,actions)),'legal in world '+i);}
  finally{b.destroy();}
 }
}
let actorNodes;
test('staged emits only completed comparable batches with moves remapped across worlds',()=>{
 const req=fixture(),emitted=[],result=runPolicy(req,'staged',r=>emitted.push(r));
 assert.equal(result.complete,true,result.error||result.reason);
 assert.deepEqual(emitted.map(r=>r.stage),['actor','screened','refined']);
 actorNodes=emitted[0].nodes;
 for(const [i,r] of emitted.entries()){
  assert.equal(r.worldsValidated,2);assertLegal(req,r.actions);
  if(i)assert.ok(r.nodes>=emitted[i-1].nodes);
 }
 assert.deepEqual(emitted[0].stats.completed_batches,[]);
 assert.equal(result.stats.completed_batches.length,2);
 for(const batch of result.stats.completed_batches){
  assert.equal(batch.total_cells,batch.candidates*batch.cells_per_candidate);
  assert.ok(batch.new_transitions<=batch.total_cells);
 }
 assert.ok(result.stats.pruned>=0);
});
test('interrupted comparison retains actor milestone and counts actual choose invocations',()=>{
 const req=fixture(),emitted=[];
 assert.ok(actorNodes>0);
 const cap=actorNodes+1,original=sim.Battle.prototype.choose;
 let actual=0,hook=0;
 function spy(...args){actual++;return original.apply(this,args);}
 sim.Battle.prototype.choose=spy;
 try{
  const result=runPolicy(req,'staged',r=>emitted.push(r),{maxChoose:cap,onNode:()=>hook++});
  assert.equal(result.complete,false);assert.equal(result.reason,'budget');
  assert.equal(result.nodes,cap);assert.equal(result.nodes,actual);assert.equal(result.nodes,hook);
  assert.deepEqual(emitted.map(r=>r.stage),['actor']);
  assert.deepEqual(result.actions,emitted[0].actions);
  assert.equal(result.milestone_nodes,emitted[0].nodes);
  assert.equal(result.stats.completed_batches.length,0);assert.equal(result.stats.discarded_batch,true);
  assert.equal(sim.Battle.prototype.choose,spy);
 }finally{sim.Battle.prototype.choose=original;}
});
test('ceiling before a recommendation emits nothing and invalid forecast gates explicitly',()=>{
 const req=fixture(),emitted=[];
 const result=runPolicy(req,'staged',r=>emitted.push(r),{maxChoose:1});
 assert.equal(result.error,'budget');assert.equal(result.nodes,1);assert.equal(emitted.length,0);
 assert.equal(runPolicy({...req,joint:false},'actor',r=>emitted.push(r)).error,'nonjoint gate');
 assert.throws(()=>runPolicy(req,'staged',()=>{},{maxChoose:0}),/ceiling/);
});
test('stock arms emit one legal recommendation within the common ceiling',()=>{
 const req=fixture();req.scenarios=req.scenarios.slice(0,1);
 for(const arm of ['actor','independent','combined','search-only']){
  const rows=[];let hook=0;
  const result=runPolicy(req,arm,r=>rows.push(r),{maxChoose:8192,onNode:()=>hook++});
  assert.ok(result.complete,arm+': '+result.reason);assert.equal(rows.length,1,arm);
  assert.ok(result.nodes<=8192);assert.equal(result.nodes,hook,arm);assertLegal(req,result.actions);
 }
});

test('known development rain/switch counterfactual preserves one attacking action; no claim on unseen battles',()=>{
 const {fixtures}=require('../../tools/audit_pruning.cjs');
 const f=fixtures.find(f=>f.id==='guard-switch-rain');
 const req={joint:true,depth:1,ledger:f.ledger,scenarios:[{...f.scenario,use_actor:true}]},emitted=[];
 const result=runPolicy(req,'staged',r=>emitted.push(r));
 assert.equal(result.complete,true,result.reason);
 assert.ok(emitted.every(r=>r.actions.some(a=>a.actor==='arcanine'&&a.move==='protect')&&
  r.actions.some(a=>a.actor==='venusaur'&&['gigadrain','sludgebomb'].includes(a.move)&&a.target==='pelipper')));
 assertLegal(req,result.actions);
 // Compare the production-like manual search-only mode separately. The
 // earlier audit's stock nonmanual depth-1 arm lacked this guard-progress gate.
 const manualSearch=runPolicy(req,'search-only');
 assert.equal(manualSearch.complete,true,manualSearch.reason);
 assert.ok(manualSearch.actions.some(a=>a.move!=='protect'));
});
