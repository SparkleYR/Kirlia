'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {owner}=require('../../tools/strategy_eval.cjs');
const {createPosition}=require('../../src/python/kirlia/simulator/live-model.cjs');
const {gate,cells,nativeLegal,runPolicy}=require('../../tools/practice_progress_policy.cjs');
const {parse}=require('../../tools/offline_arena.cjs');
const mk=(species,ability,moves)=>({species,ability,moves,nature:'Timid',evs:{hp:2,spa:32,spe:32}});
const ground=({a,z,hp=1,opp=1,poison=false,chain=0})=>{
 const scenario={own:[a],opponent:[z],allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:true}};
 const ledger={turn:6,field:{},sides:{},pokemon:{own:{[a.species]:{hp,active_turns:2,...(chain?{protected_turn:5,protect_chain:chain}:{})}},
  opponent:{[z.species]:{hp:opp,active_turns:2,...(poison?{status:'psn'}:{})}}}};
 return {scenario,ledger,request:{joint:true,scenarios:[scenario],ledger},b:createPosition(owner,scenario,ledger)};
};
function panel(f,pairs=cmds=>cmds){
 const l=nativeLegal(f.b,0),c=nativeLegal(f.b,1);
 assert.equal(c.length,1);return cells(f.b,pairs(l),c,f.scenario.known_four,{check(){},seeds:6});
}
test('two possible actions, opposite confirmed terminal outcomes: base Normal sound vs Ghost or legal Dragon attack',()=>{
 const f=ground({a:mk('salamence','intimidate',['hypervoice','dragonclaw']),z:mk('froslass','cursedbody',['shadowball']),opp:.005,hp:.47});
 try{assert.equal(f.b.p2.active[0].hp,1);const p=panel(f);assert.equal(p.criterion,'completed-outcomes');assert.equal(p.best,1);
  assert.deepEqual(p.terminal_counts,[[0,6],[6,0]]);}finally{f.b.destroy();}
});
test('Aerilate Mega sound is not rejected as Normal just because defender is Ghost',()=>{
 const f=ground({a:mk('salamencemega','aerilate',['hypervoice','dragonclaw']),z:mk('froslass','cursedbody',['shadowball']),opp:.005,hp:.47});
 try{const p=panel(f);assert.deepEqual(p.terminal_counts,[[6,0],[6,0]]);assert.equal(p.best,0);}finally{f.b.destroy();}
});
test('extra turns survived do not turn a forced terminal loss into progress',()=>{
 const f=ground({a:mk('salamence','intimidate',['protect','dragonclaw']),z:mk('froslass','cursedbody',['iceshard']),hp:.005});
 try{const p=panel(f,l=>l.slice().reverse());assert.deepEqual(p.terminal_counts,[[0,6],[0,6]]);assert.equal(p.best,0);}finally{f.b.destroy();}
});
test('consecutive Protect can be a winning chance when poison supplies progress',()=>{
 const f=ground({a:mk('heatran','flashfire',['protect','earthpower']),z:mk('froslass','cursedbody',['shadowball']),hp:.005,opp:.1,poison:true,chain:1});
 try{assert.equal(f.b.p1.active[0].volatiles.stall.counter,3);const p=panel(f,l=>l.slice().reverse());
  assert.deepEqual(p.terminal_counts,[[0,6],[3,3]]);assert.equal(p.best,1);}finally{f.b.destroy();}
});
test('incomplete non-damaging continuations do not acquire a value for stalling, and no extra native work leaks beyond cap',()=>{
 const f=ground({a:mk('gardevoir','synchronize',['calmmind']),z:mk('gardevoir','synchronize',['calmmind']),hp:.1});
 try{assert.equal(panel(f),null);const sent=[];let calls=0;
  const r=runPolicy(f.request,'recovery-seed',x=>sent.push(x),{maxChoose:2,onNode(){calls++;},softMs:6000});
  assert.equal(calls,2);assert.equal(r.reason,'retained actor at native ceiling');assert.deepEqual(sent.map(x=>x.stage),['public-actor']);}finally{f.b.destroy();}
});
test('ordinary openings remain untouched; only explicit experiment flag selects the challenger',()=>{
 const f=ground({a:mk('heatran','flashfire',['earthpower']),z:mk('froslass','cursedbody',['shadowball'])});
 try{assert.deepEqual(gate(f.request,[[{move:'earthpower'}]]),[]);
  assert.deepEqual(gate(f.request,[[{move:'protect'}]]),['actor-guard']);
  assert.equal(parse(['--self-play','--plan-challenger','--bot-side','trainer'])['plan-challenger'],true);
  assert.throws(()=>parse(['--actor','--plan-challenger']),/single/);assert.equal(parse(['--actor'])['plan-challenger'],undefined);}finally{f.b.destroy();}
});
