'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const root=path.resolve(__dirname,'../..'),read=f=>fs.readFileSync(path.join(root,f)),json=f=>JSON.parse(read(f)),digest=f=>sha(read(f)),rows=f=>z.gunzipSync(read(f)).toString().trim().split('\n').map(JSON.parse);
function main(){
 let checks=0;
 function equalFile(f,h){assert.equal(digest(f),h,'Frozen source changed: '+f);checks++;}
 const it='research/meta_independent_next/evidence/',et='research/meta_regret_early/evidence/',dt='research/meta_detached_t1/evidence/';
 const legacy=json(it+'manifest.json');for(const [f,h] of Object.entries(legacy.source))equalFile(f,h);
 equalFile('research/meta_regret_early/panel.json','bc49531567cb09027f2ddf8a4d2914320518242bd1725b14c8d9926b9c4a2bd1');
 equalFile('research/meta_regret_early/team-exports.json','ac0c68e5c06f73972e7b19c40c7a81f725f5c9901cce8aeb370da95b1af89812');
 equalFile('research/meta_actor_next/actor-visible-request.cjs','3bf59e6bbdc9ceb03c730b85e5a6b1afb0e25d63d38278876f28f65ab069d4e9');
 equalFile('research/meta_belief/belief.cjs','c29ceaac77af8d86231227ea9fae76f3925fed66a9ab9dea1eb38b8a08787748');
 equalFile('research/policy_regret/bring.cjs','c1692f33ff8fc7d618f9ea7445bcdc1e06de2e1c0abd6a0955d9d9d1043fb638');
 equalFile('research/policy_regret/source_support.cjs','998f7377f66282e0d7415d729f9aaa9b2f01ccdb0340820f7ea13875ebbd5649');
 for(const [v,f] of [['v1','feasibility.cjs'],['v2','feasibility-gender.cjs']]){
  const m=json(et+'structural-'+v+'-manifest.json');equalFile('research/meta_regret_early/'+f,m.codeHash);
 }
 for(const [f,h] of Object.entries(json(et+'reply-v1-manifest.json').files))equalFile('research/meta_regret_early/'+f,h);
 for(const [f,h] of Object.entries(json(dt+'rust-policy-parity-manifest.json').source))equalFile('research/meta_detached_t1/'+f,h);
 equalFile(it+'receipts.jsonl.gz',json(it+'summary.json').receiptsSha256);
 equalFile(et+'reply-v1.jsonl.gz',json(et+'reply-v1-summary.json').receiptSha);
 for(const [f,h] of Object.entries(json(dt+'rust-policy-parity-summary.json').sourceFiles))equalFile(dt+f,h);
 const ind=rows(it+'receipts.jsonl.gz');assert.equal(ind.length,24);assert.ok(ind.every(r=>r.ok));assert.equal(ind.reduce((n,r)=>n+r.decisions.length,0),166);
 const sv1=rows(et+'structural-v1.jsonl.gz'),sv2=rows(et+'structural-v2.jsonl.gz');assert.equal(sv1.length,64);assert.equal(sv1.reduce((n,r)=>n+r.result.nativeIdentities,0),0);assert.equal(sv2.length,64);assert.equal(sv2.reduce((n,r)=>n+r.result.nativeIdentities,0),348);
 const rep=rows(et+'reply-v1.jsonl.gz');assert.equal(rep.length,64);assert.equal(rep.filter(r=>r.completeFirstIdentityPolicy===12).length,54);assert.equal(rep.filter(r=>r.completeSecondIdentityPolicy===12).length,8);assert.equal(json(et+'reply-v1-summary.json').terminalLabels,0);
 const cache=json(et+'cache-key-audit.json');assert.equal(cache.withinDecisionDuplicates,0);assert.equal(cache.opportunities,1352);
 const old=json(dt+'native-initial-v1.json');assert.equal(old.checks,96);assert.equal(old.parity,96);assert.equal(old.strictLedgerEqual,96);
 const views=rows(dt+'rust-actual-t1-views.jsonl.gz'),rr=rows(dt+'rust-policy-parity-first-attempt.jsonl.gz');assert.equal(views.length,128);assert.ok(views.every(v=>v.ok));assert.equal(rr.length,128);assert.ok(rr.every(r=>r.ok&&r.sampleParity));assert.equal(rr.reduce((n,r)=>n+r.rows.filter(x=>x.parity).length,0),256);
 console.log(JSON.stringify({frozenSourceAndArtifactHashChecks:checks,independentReplayReceipts:ind.length,structuralV1Contexts:sv1.length,structuralV2Contexts:sv2.length,replyContexts:rep.length,initialDetachedActionParity:old.parity,actualRustViews:views.length,rustPolicyParity:256,terminalLabels:0,scope:'archive verification, not new execution or performance'}));
}
if(require.main===module){main();require('../meta_detached_general/verify-history-package.cjs').verify();require('../meta_teacher_cost/verify-cost-package.cjs').verify();}
