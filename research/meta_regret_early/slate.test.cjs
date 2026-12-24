'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{slate}=require('./slate.cjs');
const db={grassyglide:{id:'grassyglide',category:'Physical',priority:0},highhorsepower:{id:'highhorsepower',category:'Physical',priority:0},protect:{id:'protect',category:'Status',priority:4},tailwind:{id:'tailwind',category:'Status',priority:0},fakeout:{id:'fakeout',category:'Physical',priority:3},moonblast:{id:'moonblast',category:'Special',priority:0}};
const dex={moves:{get:x=>({...db[x],exists:!!db[x]})}};
function fixture(){
 const ownRequest={side:{id:'p1'},active:[{moves:[{id:'grassyglide'},{id:'highhorsepower'},{id:'protect'},{id:'fakeout'}]},{moves:[{id:'moonblast'},{id:'tailwind'}]}]};
 const a='move 2 1, move 1 1',b='move 2 2, move 1 1',g='move 1 1, move 1 1',f='move 4 1, move 1 1',p='move 3, move 1 1',w='move 2 1, move 2';
 return {dex,seat:0,ownRequest,ownLegal:[a,b,g,f,p,w],publicBoard:{active:{p1a:{hp:'12/100'},p1b:{hp:'100/100'},p2a:{hp:'8/100'},p2b:{hp:'100/100'}}},field:{terrain:{id:'grassyterrain'}},ownEntry:[1,0],ownGrounded:[true,true],actor:{status:'computed',chosen:a},independent:{status:'computed',chosen:b,rankedMapped:[{command:b,score:.3},{command:a,score:.1}]},a,b,g,f,p,w};
}
test('low-HP proven grassy terrain/grounding nominates exact priority allocation, never spent Fake Out',()=>{const x=fixture(),s=slate(x);assert.deepEqual(s.choices.map(q=>q.command),[x.a,x.b,x.g]);assert.match(s.choices[2].source,/priority/);});
test('unconfirmed grounding or lost terrain does not claim priority; speed control explored',()=>{const x=fixture();x.ownGrounded[0]=false;assert.equal(slate(x).choices[2].command,x.w);});
test('actor absent and independent unavailable fail closed',()=>{const x=fixture();assert.equal(slate({...x,actor:{status:'fallback'}}).complete,false);assert.equal(slate({...x,independent:{status:'fallback',rankedMapped:[]}}).complete,false);});
test('no opponent private menu or hidden result needed; no unmapped or duplicate root',()=>{const x=fixture();x.independent.rankedMapped.push({command:'move 500, pass',score:2});const s=slate(x);assert.equal(s.choices.length,3);assert.equal(new Set(s.choices.map(q=>q.command)).size,3);assert.ok(s.choices.every(q=>x.ownLegal.includes(q.command)));});
