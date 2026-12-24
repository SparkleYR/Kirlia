'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const root=path.resolve(__dirname,'../..'),read=f=>fs.readFileSync(path.join(root,f)),json=f=>JSON.parse(read(f)),digest=f=>sha(read(f)),rows=f=>z.gunzipSync(read(f)).toString().trim().split('\n').map(JSON.parse);
function verify(){
 let checks=0;const equalFile=(f,h)=>{assert.equal(digest(f),h,'Frozen history source/evidence changed: '+f);checks++;};
 const h='research/meta_detached_history/',g='research/meta_detached_general/',eh=h+'evidence/',eg=g+'evidence/';
 for(const v of ['v1','v2']){
  const m=json(eh+'t2-'+v+'-manifest.json');equalFile(eh+'rust-t2-actual-views.jsonl.gz',m.viewSha);for(const [f,x] of Object.entries(m.source))equalFile(h+f,x);
 }
 for(const [manifest,input] of [['fresh-v1-manifest.json','fresh-rust-own-history-views.jsonl.gz'],['t2-project-diagnostic-manifest.json','../meta_detached_history/evidence/rust-t2-actual-views.jsonl.gz']]){
  const m=json(eg+manifest);equalFile(input.startsWith('..')?eh+'rust-t2-actual-views.jsonl.gz':eg+input,m.viewSha);for(const [f,x] of Object.entries(m.source))equalFile(g+f,x);
 }
 const freshSummary=json(eg+'fresh-v1-summary.json');for(const [f,x] of Object.entries(freshSummary.hashes))equalFile(eg+f,x);
 equalFile('research/meta_public_effects/public-effects.cjs','8b31d1fc95731f08408911bbe2d4bcb2ed14ba7f9bfaf7b8cc6283cdb9842850');
 equalFile('research/md_rule_audit/flashfire_adapter.cjs','32b3ed25b528eea6c0c14f16f0c47d279e1d1737d44fb6d0205424282504f234');
 equalFile('tools/recovery_projection.cjs','8191d03b339b097b30c7ab385cd4ead71fa821e3ea107938588e66aacf225e69');
 const t2views=rows(eh+'rust-t2-actual-views.jsonl.gz');assert.equal(t2views.length,128);
 const v1=rows(eh+'t2-v1-first-attempt.jsonl.gz'),v2=rows(eh+'t2-v2-diagnostic.jsonl.gz'),v3=rows(eg+'t2-project-diagnostic.jsonl.gz');
 assert.equal(v1.length,128);assert.equal(v1.filter(r=>r.sampleParity).length,99);assert.equal(v2.length,128);assert.equal(v2.filter(r=>r.sampleParity&&r.rows.every(q=>q.parity&&q.detached.status==='computed')).length,117);
 assert.equal(v3.length,128);assert.equal(v3.filter(r=>r.sampleParity).length,119);
 const source=rows(eg+'fresh-rust-own-history-views.jsonl.gz'),stops=source.filter(r=>r.kind==='stop'),views=source.filter(r=>r.kind==='frame');
 assert.equal(stops.length,64);assert.ok(stops.every(s=>s.reason==='first T4 ordinary request, no T4 choice executed'));assert.equal(views.length,586);
 const first=rows(eg+'fresh-v1.jsonl.gz'),move=first.filter(r=>r.phase==='move'),forced=first.filter(r=>r.phase==='forced');assert.equal(first.length,586);assert.ok(first.every(r=>r.ok));assert.equal(move.length,512);assert.equal(forced.length,74);
 assert.equal(move.filter(r=>r.sampleParity&&r.rows.every(q=>q.parity&&q.detached.status==='computed')).length,471);assert.equal(forced.filter(r=>r.forced.parity).length,74);
 assert.equal(move.reduce((n,r)=>n+(r.sampleParity?r.rows.filter(q=>q.parity&&q.detached.status==='computed').length:0),0),942);
 const byTurn=[1,2,3,4].map(t=>move.filter(r=>r.turn===t&&r.sampleParity).length);assert.deepEqual(byTurn,[128,117,114,112]);
 const dynamic=json(eg+'dynamic-fresh-diagnostic.json');assert.equal(dynamic.helperSha,'8b31d1fc95731f08408911bbe2d4bcb2ed14ba7f9bfaf7b8cc6283cdb9842850');equalFile(eg+'fresh-rust-own-history-views.jsonl.gz',dynamic.sourceFrameSha);
 const keys=move.filter(r=>/public (?:dynamic typing|binding\/residual) awaiting/.test(r.projectionError||'')).map(r=>[r.case,r.seat,r.turn,r.phaseIndex].join('/')).sort();
 assert.equal(keys.length,34);assert.deepEqual(dynamic.results.map(r=>[r.case,r.seat,r.turn,r.phase].join('/')).sort(),keys);assert.ok(dynamic.results.every(r=>r.ok&&r.actualMembership&&r.variants===r.worldChecks));assert.equal(dynamic.results.reduce((n,r)=>n+r.worldChecks,0),38);
 assert.equal(freshSummary.T4RootExecuted,0);assert.equal(freshSummary.terminalLabels,0);
 const result={historyFrozenSourceAndArtifactHashes:checks,t2Original:99,t2ReplacementDiagnostic:117,t2GeneralProjectOnlyDiagnostic:119,freshMoveFrames:512,freshExactMoveFrames:471,freshComputedExactActions:942,forcedExactRawChoices:74,byTurn,dynamicMembership:34,dynamicExplicitWorlds:38,terminalLabels:0,scope:'archive verification only, not new policy performance'};
 console.log(JSON.stringify(result));return result;
}
if(require.main===module)verify();module.exports={verify};
