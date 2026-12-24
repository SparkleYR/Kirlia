'use strict';
// Independent JS inference reproduction against the Python trainer's locked
// calibration ledger and native public rows. No held full-game results.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {rank,validate}=require('./student.cjs'),{runtime}=require('../../tools/offline_arena.cjs');
function q(a,p){if(!a.length)return null;return [...a].sort((x,y)=>x-y)[Math.ceil(p*a.length)-1];}
function run(mf,rf,dir){
 const bytes=fs.readFileSync(mf),m=validate(JSON.parse(bytes)),rep=JSON.parse(fs.readFileSync(rf));
 assert.equal(rep.model_sha256,crypto.createHash('sha256').update(bytes).digest('hex'));
 const locked=rep.calibration.find(z=>z.margin===m.margin);assert(locked);
 const chosen=new Map(locked.proposals.map(z=>[z.id,z])),cx=[],owner=runtime(),dex=owner.sim.Dex.mod('champions');
 let count=0,overrides=0;
 for(const fn of fs.readdirSync(dir).sort().filter(n=>/^public-(\d+)-\d+-\d+\.json$/.test(n))){
  const g=Number(/^public-(\d+)-/.exec(fn)[1]);if(g<44||g>=56)continue; // Frozen calibration groups only
  const r=JSON.parse(fs.readFileSync(path.join(dir,fn)));assert.equal(r.split,'calibrate');
  if(!r.slate?.length)continue;count++;
  const t=performance.now(),z=rank(m,dex,r.context,r.legal,r.incumbent,Infinity,{diagnostic:true});cx.push(performance.now()-t);
  const y=chosen.get(r.id);assert.equal(z.choice,y?.command??r.incumbent);assert.equal(z.revised,!!y);
  if(y){overrides++;assert.ok(Math.abs(z.gain-y.score)<1e-8);}
 }
 assert.equal(overrides,chosen.size);
 return {verified_calibration_contexts:count,verified_revisions:overrides,diagnostic:!m.calibration_gate,student_only_ms:{p50:q(cx,.5),p95:q(cx,.95),max:q(cx,1)}, note:'Single-process online feature/nomination/ranking timing on calibration public records, excludes actor generation. Explicit diagnostic scoring if rejected.'};
}
if(require.main===module)console.log(JSON.stringify(run(...process.argv.slice(2)),null,2));
module.exports={run};
