'use strict';
// Portable re-derivation from saved first-attempt gzip instead of loose receipt files.

// Separate mechanics recheck on every fresh ordinary frame whose original
// general detached provider abstained on dynamic typing/binding. No old
// decision relabel, no tactical action or hidden duration selection.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),assert=require('node:assert/strict'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const {runtime}=require('../meta_independent_next/qualify.cjs'),{CANDIDATE,FORMAT}=require('../native_migration/runtime.cjs'),{buildSample}=require('../../tools/recovery_projection.cjs'),{previewPrefix}=require('../meta_detached_t1/project.cjs'),{ownRequest}=require('../meta_independent_next/raw-menu.cjs'),P=require('../meta_regret_early/team-exports.json');
const ESHA='8b31d1fc95731f08408911bbe2d4bcb2ed14ba7f9bfaf7b8cc6283cdb9842850';
function main(){
 const [input,firstDir,out]=process.argv.slice(2),helper=path.resolve(process.env.KIRLIA_PUBLIC_EFFECTS);assert.equal(sha(fs.readFileSync(helper)),ESHA);const E=require(helper),{owner,lines}=runtime(process.env.KIRLIA_7AA,CANDIDATE);
 const first=z.gunzipSync(fs.readFileSync(firstDir)).toString().trim().split('\n').map(JSON.parse),groups=new Map(),all=z.gunzipSync(fs.readFileSync(input)).toString().trim().split('\n').map(JSON.parse).filter(r=>r.kind==='frame');
 assert.equal(first.length,all.length);
 for(const [i,r] of all.entries()){
  const x=first[i];assert.equal(x.case,r.meta.case);assert.equal(x.seat,r.seat);assert.equal(x.turn,r.meta.turn);
  if(!/public (?:dynamic typing|binding\/residual) awaiting/.test(x.projectionError||''))continue;
  const a=groups.get(r.meta.case)||[];a.push(r);groups.set(r.meta.case,a);
 }
 const lookup=new Map(P.groups.filter(g=>g.split==='feasibility').flatMap(g=>g.teams.flatMap(t=>t.variants.map(v=>[v.sha256,v]))));
 const results=[];
 for(const [caseId,rows] of groups){
  const meta=rows[0].meta,teams=meta.pair.map(h=>owner.sim.Teams.import(lookup.get(h).paste)),b=new owner.sim.Battle({formatid:FORMAT,p1:{name:'p1',team:teams[0]},p2:{name:'p2',team:teams[1]},seed:meta.seed,send(){}});let at=0;
  try{
   for(const r of rows){
    const i=r.seat,frame=r.frame;
    for(const phase of r.meta.attempts.slice(at)){for(const a of phase)assert.equal(b.choose(b.sides[a.seat].id,a.cmd),a.kind==='accepted');at++;}
    const row={case:caseId,seat:i,turn:r.meta.turn,phase:r.meta.phaseIndex,ok:false,proof:null,actualMembership:null,variants:null,worldChecks:0};
    try{
     assert.deepEqual(previewPrefix(lines(b)),frame.publicPrefix);
     const proof=E.evidence(owner,{publicLines:frame.publicPrefix,seat:i,ownRegistration:frame.ownRegistration});row.proof=proof;
     if(proof.issues.length){row.reason='public proof abstention';results.push(row);continue;}
     const assignments=E.variants(proof);row.variants=assignments.length;
     // Evaluator-only actual effect membership, after public proof/variants
     // frozen, never passed into helper or used to select one condition.
     const actualMon=t=>b.sides[+t.slot[1]-1].active['ab'.indexOf(t.slot[2])],actual={type:[],binding:[]};
     for(const t of proof.type){const m=actualMon(t);actual.type.push({slot:t.slot,species:m?.species.id,types:m?.getTypes(),ability:m?.ability,consumed:m?.abilityState?.[t.ability]===true});}
     for(const t of proof.binding){const m=actualMon(t),v=m?.volatiles?.partiallytrapped;actual.binding.push({slot:t.slot,species:m?.species.id,duration:v?.duration,divisor:v?.boundDivisor,sourceSlot:v?.source?.getSlot(),trapped:m?.trapped});}
     row.actualMembership=proof.type.every((t,j)=>actual.type[j].species===t.species&&actual.type[j].types?.join('/')===t.type&&actual.type[j].ability===t.ability&&actual.type[j].consumed)&&proof.binding.every((t,j)=>actual.binding[j].species===t.species&&t.remaining.includes(actual.binding[j].duration)&&t.divisors.includes(actual.binding[j].divisor)&&actual.binding[j].sourceSlot===t.source.slot);
     // Missing active proof must also be detected (not vacuous success).
     const typeMissing=[],bindingMissing=[];
     for(const s of b.sides)for(const [j,m] of s.active.entries())if(m&&!m.fainted){
      const slot=s.id+'ab'[j],changed=m.getTypes().join('/')!==m.species.types.join('/')&&(m.abilityState?.protean||m.abilityState?.libero);
      if(changed&&!proof.type.some(t=>t.slot===slot))typeMissing.push(slot);
      if(m.volatiles.partiallytrapped&&!proof.binding.some(t=>t.slot===slot))bindingMissing.push(slot);
     }
     row.actualMembership=row.actualMembership&&!typeMissing.length&&!bindingMissing.length;row.actual={...actual,typeMissing,bindingMissing};
     const sample=buildSample({b,i,ownTeam:frame.ownRegistration,revision:r.meta.phaseIndex+1,lines:lines(b)});
     if(!sample.sample||sample.unsupported){row.reason='base public source projection unsupported: '+sample.unsupported;results.push(row);continue;}
     for(const [j,v] of assignments.entries()){
      const w=E.createPosition(owner,sample.sample.scenario,sample.sample.ledger,proof,v,j);try{
       const mon=t=>w.sides[t.side==='own'?0:1].active.find(m=>m?.species.id===t.species&&!m.fainted);
       for(const t of proof.type){assert.equal(mon(t).getTypes().join('/'),t.type);assert.equal(mon(t).abilityState[t.ability],true);}
       for(const t of proof.binding){const x=mon(t).volatiles.partiallytrapped;assert.equal(x.duration,v[t.slot].duration);assert.equal(x.boundDivisor,v[t.slot].divisor);assert.equal(x.source.species.id,t.source.species);}
       row.worldChecks++;
      }finally{w.destroy();}
     }
     row.ok=row.actualMembership&&row.worldChecks===assignments.length;
     if(!row.ok)row.reason='evaluator membership mismatch';
    }catch(e){row.reason=e.message;}
    results.push(row);console.log(caseId,r.meta.turn,i,row.ok,row.proof?.issues.length,row.variants,row.reason||'');
   }
  }finally{b.destroy();}
 }
 fs.writeFileSync(out,JSON.stringify({schema:'md-fresh-dynamic-mechanical-v1',scope:'all originally dynamic-abstained fresh frames, helper independent exact public evidence; no policy outcome or labels',helperSha:ESHA,sourceFrameSha:sha(fs.readFileSync(input)),selected:results.length,results},null,2)+'\n',{flag:'wx'});
}
if(require.main===module)main();
