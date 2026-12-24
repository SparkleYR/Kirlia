'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{publicFeatures,pairedTarget}=require('./offline_teacher_gate.cjs');
const base={schema:'public-information-state-v1',nativeRevision:'7aa073fb2e466ad984fa24619312f87e42543a46',grammarSha256:'04cc3ac20adfb2c86ac203902383d01916b4ca5370641e1a2ae0b1d73b8f9bb3',priorSha256:'a'.repeat(64),seat:0,publicPrefix:['|turn|1'],ownRegistration:Array.from({length:6},(_,i)=>({species:'synthetic-'+i})),ownVisibleRequest:{side:{id:'p1'}},ownPastCommands:[],rawMenu:['guard','pressure'],unknownMass:.2};
const cell=(action,root,k,outcome,next='x')=>({cellKey:k,complete:true,outcome,witness:[{nodeKey:root,menu:base.rawMenu,action},{nodeKey:'same-visible-next',menu:['x','y'],action:next}]});
function fixture(f=base){
 const root=publicFeatures(f).key,expectedCells=[{cellKey:'particleA/private',weight:.5},{cellKey:'particleB/private',weight:.5}];
 const anchorCommand='pressure';
 return {blockId:'synthetic-block',expectedCells,anchorCommand,candidates:[{command:'pressure',cells:[cell('pressure',root,expectedCells[0].cellKey,.5),cell('pressure',root,expectedCells[1].cellKey,.5)]},{command:'guard',cells:[cell('guard',root,expectedCells[0].cellKey,1),cell('guard',root,expectedCells[1].cellKey,.5)]}]};
}
test('paired synthetic outcomes only, explicit unknown interval; overlapping improvement not certified',()=>{
 const r=pairedTarget(base,fixture());const q=r.labels.find(x=>x.command==='guard');
 assert.ok(Math.abs(q.knownOutcome-.75)<1e-9);assert.ok(Math.abs(q.deltaLower)<1e-9);
 assert.equal(r.certified,null);assert.equal(r.abstain,true);assert.ok(!JSON.stringify(r).includes('particleA'));
 const noUnknown={...base,unknownMass:0};assert.equal(pairedTarget(noUnknown,fixture(noUnknown)).certified,'guard');
});
test('missing/partial terminal cell rejected, not a score',()=>{const a=fixture();a.candidates[1].cells.pop();assert.throws(()=>pairedTarget(base,a),/Missing paired/);const b=fixture();b.candidates[0].cells[0].complete=false;assert.throws(()=>pairedTarget(base,b),/Incomplete/);});
test('same visible subsequent node cannot switch action for its hidden particle',()=>{const a=fixture();a.candidates[1].cells[1].witness[1].action='y';assert.throws(()=>pairedTarget(base,a),/Strategy fusion/);});
test('public feature whitelist rejects hidden roster, private request line and wrong pin; native inputs still require qualified adapter',()=>{
 assert.throws(()=>publicFeatures({...base,actualOpponentTeam:['secret']}),/Unexpected/);
 assert.throws(()=>publicFeatures({...base,publicPrefix:['|request|secret']}),/Private/);
 assert.throws(()=>publicFeatures({...base,nativeRevision:'old'}),/Mixed/);
});
