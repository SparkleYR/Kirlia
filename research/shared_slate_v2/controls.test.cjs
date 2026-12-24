'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const T=require('./teacher.cjs'),{slateFromEncoded}=require('./slate.cjs'),{N}=require('../distillation_v2/encoder.cjs');
function mk(rows){return {names:N,commands:rows.map((_,i)=>'legal-'+i),keys:rows.map((_,i)=>'pair-'+i),x:rows.map(row=>N.map(k=>row[k]||0))};}
test('public candidate nomination always retains actor first, unique exact commands, max six, no dependence on menu enumeration order',()=>{
 const e=mk([{}, {attack:1,hit_damage:1,immunity_waste:1},{attack:1,first_finish:1},{guard:1,guard_attack:1},{speed_control:1},{switch:1,weak_switch:1},{attack:1,priority_finish:1},{heal:1}]);
 const a=slateFromEncoded(e,'legal-0'),b=slateFromEncoded({...e,commands:e.commands.toReversed?e.commands.toReversed():e.commands.slice().reverse(),keys:e.keys.slice().reverse(),x:e.x.slice().reverse()},'legal-0');
 assert.deepEqual(a,b);assert.equal(a.commands[0],'legal-0');assert.equal(a.commands.length,6);assert.equal(new Set(a.commands).size,6);
});
test('no fabricated actions for singleton; missing anchor rejected',()=>{const e=mk([{}]);assert.deepEqual(slateFromEncoded(e,e.commands[0]).commands,e.commands);assert.throws(()=>slateFromEncoded(e,'absent'));});
test('full-slate pairing masks a censored outcome across EVERY candidate and both worlds',()=>{
 const A=Array(16).fill(0),x=A.map((_,k)=>k%4?1:0),B=[...x];B[0]=null;
 const q=T.reduce([{grid:[A,x]}, {grid:[A,B]}],['a','b'],'a');
 assert.equal(q.block_count,15);assert.equal(q.block_indices.includes(0),false);assert.equal(q.labels[0].worlds[0].samples,15);assert.equal(q.labels[1].worlds[0].robust,.65*.75);
 assert.equal(q.preferred,'b');
});
test('one-world successes or unrepresented reply strata cannot certify a cross-world override',()=>{
 const a=Array(16).fill(.5),b=Array(16).fill(1),c=Array(16).fill(0);
 const q=T.reduce([{grid:[a,b]},{grid:[a,c]}],['x','y'],'x');assert.equal(q.preferred,null);
 const z=a.map((x,k)=>k%4===3?null:x);const m=T.reduce([{grid:[z,b]},{grid:[z,b]}],['x','y'],'x');
 assert.equal(m.block_count,12);assert.ok(!m.labels.some(x=>x.eligible));assert.equal(m.preferred,null);
});
