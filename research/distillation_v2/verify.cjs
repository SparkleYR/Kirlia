'use strict';
// Offline evidence audit: reconstruct authoritative games from recorded
// legal commands, and rerun only the public learned readout from its inputs.
const fs=require('node:fs'),crypto=require('node:crypto'),A=require('node:assert/strict');
const {runtime,publicLines}=require('../../tools/offline_arena.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const H=require('./held.cjs'),E=require('./encoder.cjs'),S=require('./student.cjs'),owner=runtime(),digest=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
function verify(man,model,rows){
 const ids=new Set();let games=0,scores=0,revisions=0,legalChecks=0;
 for(const r of rows){
  const key=[r.group,r.seat,r.arm].join(':');A.ok(!ids.has(key));ids.add(key);
  if(r.status!=='complete')continue;
  const group=man.groups[r.group];A.equal(group.seeds[r.seat],r.seed);
  const b=H.create(group,r.seat);try{
   for(let step=0;step<r.trace.length;step++){
    const cs=r.trace[step],pending=b.sides.map(s=>!!s.requestState);
    for(let i=0;i<2;i++)if(pending[i]){
     const legal=arenaLegal(owner,b,i);A.ok(legal.includes(cs[i]));legalChecks++;
     if(b.sides[i].requestState==='move'){
      const j=r.journal.find(x=>x.revision===step&&x.seat===i);A.ok(j);A.ok(legal.includes(j.actor));A.equal(j.choice,cs[i]);
      if(j.learner&&!j.learner.tardy&&!j.learner.unsupported){
       const ctx={seat:i,public_prefix:publicLines(b),own_registration:group.teams[i],own:E.declassifyOwn(b.sides[i])},got=S.rank(model,b.dex,ctx,legal,j.actor);
       A.equal(got.choice,j.learner.choice);A.ok(Math.abs(got.gain-j.learner.gain)<1e-9);scores++;revisions+=Number(got.revised);
      }
     }
    }
    for(let i=0;i<2;i++)if(pending[i])A.ok(b.choose(b.sides[i].id,cs[i]));
   }
   A.ok(b.ended);A.equal(digest(publicLines(b)),r.transcript);A.equal(b.winner===b.sides[r.seat].name?1:b.winner?0:.5,r.outcome);games++;
  }finally{b.destroy();}
 }
 A.equal(ids.size,man.groups.length*4);
 return {intended_attempts:ids.size,verified_games:games,native_legal_checks:legalChecks,student_public_score_reproduced:scores,student_overrides_reproduced:revisions};
}
if(require.main===module){const [mf,m,...files]=process.argv.slice(2),man=JSON.parse(fs.readFileSync(mf)),model=JSON.parse(fs.readFileSync(m)),rows=files.flatMap(p=>fs.readFileSync(p,'utf8').trim().split('\n').map(JSON.parse));
 console.log(JSON.stringify(verify(man,model,rows),null,2));}
module.exports={verify};
