'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{summarize}=require('./generate.cjs');
const grid=(a,b,c)=>({candidates:c?['base','alt','single']:['base','alt'],grid:c?[a,b,c]:[a,b]});
const N=Array(12).fill(0),W=Array(12).fill(1);
test('consistent matched terminal advantage needed in BOTH plausible hidden worlds',()=>{
 const r=summarize([grid(N,W,W),grid(N,W)],'base');
 assert.equal(r.preferred,'alt');assert.ok(r.labels.every(x=>x.action!=='single'));
 const d=summarize([grid(N,W),grid(W,N)],'base');assert.equal(d.preferred,null);assert.match(d.abstain_reason,/disagreement/);
});
test('insufficient paired samples or tiny margin cannot label a stronger action',()=>{
 const r=summarize([grid(N.slice(0,3),W.slice(0,3)),grid(N,W)],'base');assert.equal(r.preferred,null);assert.ok(r.labels.every(x=>!x.eligible));
 const a=Array(12).fill(1);a[7]=0;const j=summarize([grid(a,W),grid(a,W)],'base');assert.equal(j.preferred,null);
});
