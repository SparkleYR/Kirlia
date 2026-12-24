'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),assert=require('node:assert/strict'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const root=path.resolve(__dirname,'../..'),read=f=>fs.readFileSync(path.join(root,f)),json=f=>JSON.parse(read(f)),dir='research/meta_teacher_cost/';
function verify(){
 let checks=0;const equal=(f,h)=>{assert.equal(sha(read(f)),h,'Frozen cost source/evidence changed: '+f);checks++;};
 const summary=json(dir+'evidence/summary.json'),lock=json(dir+'manifest.json');
 equal(dir+'manifest.json','fe863e1f73011c1bf8d2649b82e4dd25450849beb853240321cefb83ab8b69c8');
 equal(dir+'manifest.json',summary.manifestSha);equal(dir+'pilot.cjs',lock.programSha);equal(dir+'evidence/first-attempt.jsonl.gz',summary.receiptSha);
 equal('research/meta_actor_next/actor-visible-request.cjs',lock.actorSha);
 equal('research/meta_ui_next/request-boundary/phase.cjs',lock.phaseSha);equal('research/meta_ui_next/scripted.cjs',lock.scriptSha);
 const rows=z.gunzipSync(read(dir+'evidence/first-attempt.jsonl.gz')).toString().trim().split('\n').map(JSON.parse),planned=lock.rows.flatMap(row=>['actor','independent'].flatMap(ref=>row.context.rolls.map((roll,k)=>({row,ref,roll,k}))));
 assert.equal(rows.length,8);assert.equal(planned.length,8);let complete=0,branches=0,choose=0;
 for(const [i,r] of rows.entries()){
  const {row,ref,roll,k}=planned[i];assert.equal(r.id,row.context.id);assert.equal(r.ref,ref);assert.deepEqual(r.roll,roll);assert.equal(r.k,k);
  if(!r.complete){assert.equal(r.branches,null);continue;}
  complete++;assert.equal(r.branches.length,3);assert.ok(r.elapsedMs<=lock.blockMs);assert.ok(r.nativeChoose<=lock.blockNativeChoose);choose+=r.nativeChoose;
  const keys=new Map();for(const [j,b] of r.branches.entries()){
   branches++;assert.deepEqual(b.candidate,row.common.choices[j]);assert.ok(b.tape.length>0&&b.publicHash);
   const root=b.tape[0].attempts;assert.equal(root.length,2);assert.ok(root.every(a=>a.accepted));
   assert.equal(root.find(a=>a.seat===row.context.focus).command,b.candidate.command);
   assert.equal(root.find(a=>a.seat!==row.context.focus).command,row.replies[ref].command);
   for(const d of b.decisions){const old=keys.get(d.keyHash);if(old!==undefined)assert.equal(d.raw,old,'public-equivalent continuation choice disagreement');keys.set(d.keyHash,d.raw);}
  }
 }
 assert.equal(complete,8);assert.equal(branches,24);assert.equal(summary.completeBlocks,8);assert.equal(summary.completeTerminalBranches,24);assert.equal(choose,summary.nativeChoose.total);
 const result={costFrozenHashChecks:checks,completeConditionalBlocks:complete,completeConditionalBranches:branches,nativeChoose:choose,scope:'archived conditional cost completeness and tape structure only, no win-rate or performance comparison'};
 console.log(JSON.stringify(result));return result;
}
if(require.main===module)verify();module.exports={verify};
