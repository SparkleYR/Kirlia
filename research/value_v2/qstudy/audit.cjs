'use strict';
// Rebuild board prefixes from synthetic manifests and archived decisions; verify that
// stored features/ranking can be reproduced without reading the terminal outcome tapes.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),zlib=require('node:zlib'),A=require('node:assert/strict');
const B=require('../generate.cjs'),P=require('../expansion/preservation.cjs'),G=require('./generate.cjs'),Q=require('./qscore.cjs'),{publicLines}=require('../../../tools/offline_arena.cjs');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function run(dir){
 const report=JSON.parse(fs.readFileSync(path.join(dir,'models/report.json'))),model=JSON.parse(fs.readFileSync(path.join(dir,'models/paired_q.json'))),
      man=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'))),rows=[];
 for(const p of fs.readdirSync(dir).filter(f=>/^part-\d+\.jsonl\.gz$/.test(f)))for(const l of zlib.gunzipSync(fs.readFileSync(path.join(dir,p))).toString().trim().split('\n'))rows.push(JSON.parse(l));
 rows.sort((a,b)=>a.group-b.group||a.seat-b.seat);
 let attempt=0,prefixes=0,missing=0,matches=0,rebuilds=0,outcomeReplays=0;
 for(const r of rows){
  let last=null;
  for(const t of r.tries){attempt++;const b=B.make(G.owner,man.groups[r.group].teams,t.seed);try{
   for(const [i,c] of t.trace.entries()){if(i>0&&P.eligibility(b,r.seat))throw Error('Eligible board skipped before recorded root');B.appendStep(b,c);}
   if(t.reached){A.deepEqual(hash(publicLines(b)),t.publicPrefix);A.deepEqual(P.eligibility(b,r.seat),r.eligible);prefixes++;last=G.owner.clone(b);}
   else {A.ok(b.ended);A.equal(hash(publicLines(b)),t.terminal);}
  }finally{b.destroy();}}
  if(r.missing){A.equal(last,null);missing++;continue;}
  try{
   A.ok(last);if(r.group%11===0){const c=G.context(last,r.seat,r.group,r.eligible);A.deepEqual(c.ours,r.ours);A.deepEqual(c.foes,r.foes);A.deepEqual(c.grid,r.grid);rebuilds++;}
   if(r.split==='evaluate'){
    const row=report.held.per_seat_board.find(x=>x.group===r.group&&x.seat===r.seat),z=Q.rank(model,r.grid);
    A.equal(z.index,row.methods.paired_q.picked);
    A.ok(z.scores.every((v,i)=>Math.abs(v-row.methods.paired_q.score_grid[i])<1e-9));matches++;
   }
   if(r.group%13===0){
    const t=r.labels[0][0][0],b=G.owner.clone(last);b.prng=new G.owner.sim.PRNG(t.seed);try{for(const pair of t.steps)B.appendStep(b,pair);A.ok(b.ended);A.equal(hash(publicLines(b)),t.transcript);A.equal(b.winner===b.sides[r.seat].name?1:b.winner?0:.5,t.y);outcomeReplays++;}finally{b.destroy();}
   }
  }finally{last?.destroy();}
 }
 return {attempts:rows.length,all_discovery_prefixes:attempt,eligible_prefixes:prefixes,missing,held_js_choice_and_score_agreement:matches,independent_source_feature_regenerations:rebuilds,sampled_additional_terminal_replays:outcomeReplays};
}
if(require.main===module)console.log(JSON.stringify(run(process.argv[2]),null,2));
module.exports={run};
