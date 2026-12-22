'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {describe}=require('../../tools/practice_terminal_ties.cjs');
const active=[{hp:10},{hp:0,fainted:true}],b={sides:[{active},{active}]};
const row=(cmd,win=0)=>({cmd,win,loss:6-win,censored:0});
test('a tied, all-lost terminal grid does not report an arbitrary empty ally as uniquely best',()=>{
 const r=describe([row('move 1 -2, pass'),row('move 1 1, pass'),row('move 2, pass')],b,0);
 assert.equal(r.status,'no unique sampled best');assert.equal(r.recommendation,null);
 assert.equal(r.excluded_empty_targets,1);assert.equal(r.tied_commands.length,2);
 const s=describe([row('move 1 -2, pass',6),row('move 1 1, pass',5),row('move 2, pass',1)],b,0);
 assert.equal(s.recommendation,'move 1 1, pass');
});
