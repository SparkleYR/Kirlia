'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {scheduledSeeds}=require('./audit.cjs'),{stableMoveOrder,pointsVariants}=require('./fresh_pairs.cjs');
test('fresh teacher seed domain is deterministic, independent per context and block, preserved splits',()=>{
 const h={manifest:'a',public:'b',syntheticReplay:'c'};
 const a=scheduledSeeds(h,{id:'7-0-1',split:'train'}),b=scheduledSeeds(h,{id:'7-1-1',split:'train'});
 assert.deepEqual(a,scheduledSeeds(h,{id:'7-0-1',split:'train'}));assert.equal(a.length,16);assert.equal(a.filter(x=>x.policyStratum===0).length,8);assert.equal(a.filter(x=>x.policyStratum===1).length,8);assert.equal(new Set(a.map(x=>JSON.stringify(x.rng))).size,16);
 assert(a.every(x=>x.rng.length===4&&x.rng.every(v=>Number.isInteger(v)&&v>=0&&v<65536)));
 assert(!a.some(x=>b.some(y=>JSON.stringify(y.rng)===JSON.stringify(x.rng))));
 assert.notDeepEqual(a,scheduledSeeds(h,{id:'7-0-1',split:'evaluate'}));
});
test('source linked move order preserves same shared raw slots, not old commands or invented moves',()=>{
 const r=stableMoveOrder(['Tailwind','Protect','Moonblast','Encore'],['Taunt','Tailwind','Protect','Moonblast']);
 assert.deepEqual(r,['Tailwind','Protect','Moonblast','Taunt']);
 assert.deepEqual([...new Set(r)].sort(), ['Taunt','Tailwind','Protect','Moonblast'].sort());
});
test('fresh hidden Speed point hypotheses remain legal 66-point reallocations',()=>{
 const x={hp:32,atk:32,spe:2},v=pointsVariants(x);assert(v.length);
 assert(v.every(a=>Object.values(a).every(n=>n>=0&&n<=32&&Number.isInteger(n))&&Object.values(a).reduce((a,b)=>a+b,0)===66));
});
const L=require('./labels.cjs');
function completeResults(schedule,alt=1){
 return [0,1].map(world=>({world,cells:schedule.flatMap(block=>['anchor','alt'].map(command=>({block:block.block,command,result:{complete:true,outcome:command==='anchor'?0:alt}})))}));
}
test('regenerated label reduction uses complete matched whole blocks across both worlds and policy IDs',()=>{
 const s=scheduledSeeds({a:'seed'},{id:'a',split:'train'}),rs=completeResults(s);
 assert.equal(L.reduce(rs,['anchor','alt'],s).preferred,'alt');
 rs[0].cells.find(c=>c.command==='alt'&&c.block===0).result={complete:false,outcome:null};
 let z=L.reduce(rs,['anchor','alt'],s);assert.equal(z.blockCount,15);assert(!z.blockIndices.includes(0));
 rs[1].cells.filter(c=>c.command==='alt'&&s[c.block].policyStratum===1).forEach(c=>c.result={complete:false,outcome:null});
 z=L.reduce(rs,['anchor','alt'],s);assert.equal(z.preferred,null);assert.equal(z.policyBlockCounts[1],0);
});
test('teacher label reducer retains anchor when fresh worlds disagree',()=>{
 const s=scheduledSeeds({a:'seed'},{id:'a',split:'train'}),rs=completeResults(s);
 rs[1].cells.filter(c=>c.command==='alt').forEach(c=>c.result.outcome=0);
 assert.equal(L.reduce(rs,['anchor','alt'],s).preferred,null);
});
test('provider qualification absent or stale is not implicit authorization',()=>{
 assert.throws(()=>L.qualification(null),/Unqualified/);
 assert.throws(()=>L.qualification({schema:'teacher-regeneration-7aa-qualified-provider-v1',nativePin:'7aa073fb2e466ad984fa24619312f87e42543a46',backend:'matched-js-native',scope:'local-synthetic-practice-teacher',proofs:{}}),/Missing qualification proof/);
});
