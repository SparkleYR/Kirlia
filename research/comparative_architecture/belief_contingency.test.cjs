'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{solve,fusedRoot,matrix2,toy}=require('./belief_contingency.cjs');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,JSON.stringify({a,b}));
const beliefs=(p=.5,u=0)=>[{state:'fast-root',weight:p*(1-u)},{state:'slow-root',weight:(1-p)*(1-u)}];
const row=(r,a)=>r.choices.find(q=>q.action===a);
test('strategy fusion reverses root ranking; actual public policy shares action when hidden worlds indistinguishable',()=>{
 const g=toy(),r=solve(g,beliefs(),0,2),f=fusedRoot(g,beliefs(),2);
 assert.equal(f.action,'pressure');close(f.values.find(x=>x.action==='pressure').value,1);
 assert.equal(r.bestLowerAction,'probe');assert.equal(r.certifiedAction,'probe');close(row(r,'pressure').conditionalKnown,.5);close(row(r,'probe').conditionalKnown,.7);
 const hidden=row(r,'pressure').policy.children;assert.equal(hidden.length,1);assert.equal(hidden[0].observation,'no distinguishing reveal');assert.ok(['guardFast','strikeSlow'].includes(hidden[0].policy.action));
});
test('contingent action only after public reveal; inconclusive stays one shared node',()=>{
 const r=solve(toy(),beliefs(),0,2),children=row(r,'probe').policy.children;
 assert.equal(children.length,3);
 assert.equal(children.find(q=>q.observation.endsWith('=fast')).policy.action,'guardFast');
 assert.equal(children.find(q=>q.observation.endsWith('=slow')).policy.action,'strikeSlow');
 const u=children.filter(q=>q.observation==='probe inconclusive');assert.equal(u.length,1);close(u[0].probabilityConditionalKnown,.25);
 assert.ok(['guardFast','strikeSlow'].includes(u[0].policy.action));
 close(u[0].value,.4);
 assert.ok(!JSON.stringify(row(r,'probe').policy).includes('fast-root'));
});
test('probing is not mechanically preferred: zero information and skewed evidence both flip optimal action',()=>{
 assert.equal(solve(toy({reveal:0}),beliefs(),0,2).bestLowerAction,'withdraw');
 assert.equal(solve(toy(),beliefs(.8),0,2).bestLowerAction,'pressure');
});
test('explicit unknown support, no invented hidden world, overlapping bounds cannot certify dominance',()=>{
 const r=solve(toy(),beliefs(.5,.2),.2,2);
 assert.equal(r.certifiedAction,null);assert.equal(r.abstain,true);assert.equal(r.bestLowerAction,'probe');
 close(row(r,'probe').lower,.56);close(row(r,'probe').upper,.76);close(row(r,'pressure').lower,.4);close(row(r,'pressure').upper,.6);
 assert.deepEqual(solve(toy(),[],1,2),{unknownMass:1,abstain:true,certifiedAction:null,lower:0,upper:1});
});
test('reject missing own legal request in public key and invalid mass or cutoff instead of leaking latent world',()=>{
 const g=toy();delete g['slow-hidden'].actions.guardFast;
 assert.throws(()=>solve(g,beliefs(),0,2),/public observation insufficient/);
 assert.throws(()=>solve(toy(),beliefs(),.2,2),/mass/);
 assert.throws(()=>solve(toy(),beliefs(),0,1),/bounded cutoff/);
});
test('simultaneous root matrix requires a mixed strategy; sequential opponent knowledge is an invalid pessimistic model',()=>{
 const r=matrix2([[1,0],[0,1]]);close(r.pFirst,.5);close(r.security,.5);close(r.pureSecurity,0);
 const p=matrix2([[.9,.7],[.5,.4]]);close(p.pFirst,1);close(p.security,.7);
});
