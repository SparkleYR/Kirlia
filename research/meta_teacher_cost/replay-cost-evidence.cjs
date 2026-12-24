'use strict';
// Optional matched JS exact replay of saved tapes; no new policy decision,
// root selection, labels or parameter fitting. Separate from frozen timing.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),assert=require('node:assert/strict'),{load,CANDIDATE,FORMAT}=require('../native_migration/runtime.cjs'),{ownRequest}=require('../meta_independent_next/raw-menu.cjs'),Phase=require('../meta_ui_next/request-boundary/phase.cjs'),sha=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
const lock=require('./manifest.json');
function main(){
 const dir=process.env.KIRLIA_7AA,owner=load(dir,CANDIDATE),extract=require(path.join(dir,'dist/sim/battle.js')).extractChannelMessages,lines=b=>extract(b.log.join('\n'),[0])[0].filter(l=>l&&l!=='|'&&!l.startsWith('|t:|'));
 const rows=z.gunzipSync(fs.readFileSync(path.join(__dirname,'evidence/first-attempt.jsonl.gz'))).toString().trim().split('\n').map(JSON.parse);let n=0;
 for(const r of rows)if(r.complete){
  const ctx=lock.rows.find(x=>x.context.id===r.id),{teams,orders,setupSeed,publicHash,ownHashes}=ctx.source;
  for(const branch of r.branches){
   const b=new owner.sim.Battle({formatid:FORMAT,p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])},seed:setupSeed,send(){}});
   try{for(let i=0;i<2;i++)assert.ok(b.choose(b.sides[i].id,orders[i]));assert.equal(sha(lines(b)),publicHash);assert.deepEqual(b.sides.map((s,i)=>sha(ownRequest(s.activeRequest,i))),ownHashes);
    b.prng=new owner.sim.PRNG(r.roll);assert.equal(sha(lines(b)),publicHash);
    for(const phase of branch.tape){assert.deepEqual(b.sides.map(s=>s.requestState||''),phase.phase);for(const a of phase.attempts)assert.deepEqual(Phase.submit(b,a.seat,a.command,lines),a);}
    assert.ok(b.ended);assert.equal(sha(lines(b)),branch.publicHash);assert.equal(b.winner||'draw',branch.winner);n++;
   }finally{b.destroy();}
  }
 }
 assert.equal(n,24);console.log(JSON.stringify({exactConditionalTapeReplays:n,native:CANDIDATE,scope:'no new policy decisions, labels or timing claim'}));
}
if(require.main===module)main();
