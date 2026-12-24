'use strict';
// Actual fresh Rust declassified own histories vs corrected matched direct JS
// mechanical policy parity. No current selected move applied for comparison,
// except frozen public prefix generation receipts to reach next checkpoint.
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path'),assert=require('node:assert/strict'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const {runtime}=require('../meta_independent_next/qualify.cjs'),{CANDIDATE,FORMAT}=require('../native_migration/runtime.cjs'),{menu,ownRequest}=require('../meta_independent_next/raw-menu.cjs'),{buildSample}=require('../../tools/recovery_projection.cjs'),I=require('../meta_independent_next/independent.cjs'),D=require('./rank.cjs'),{project}=require('./project.cjs'),{choose:detachedReplacement}=require('./replacement.cjs'),{boardState,policyBoard}=require('../meta_ui_next/annotations.cjs'),S=require('../meta_ui_next/scripted.cjs'),{previewPrefix}=require('../meta_detached_t1/project.cjs');
const EXPORT=require('../meta_regret_early/team-exports.json'),ASHA='3bf59e6bbdc9ceb03c730b85e5a6b1afb0e25d63d38278876f28f65ab069d4e9';
function diff(a,b,key='',out=[]){if(Object.is(a,b))return out;if(a===null||b===null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b)){out.push({field:key,detached:a,direct:b});return out;}for(const k of new Set([...Object.keys(a),...Object.keys(b)])){if(out.length>=30)break;diff(a[k],b[k],key+'.'+k,out);}return out;}
const normalizedUnknown=x=>{const q=structuredClone(x);for(const slot of q.active||[])for(const m of slot?.moves||[])for(const k of ['pp','maxpp','target'])if(m[k]===undefined)m[k]=null;return q;};
function main(){
 const [input,out]=process.argv.slice(2),file=path.resolve(process.env.KIRLIA_VISIBLE_ACTOR);assert.equal(sha(fs.readFileSync(file)),ASHA);const A=require(file),{owner,lines}=runtime(process.env.KIRLIA_7AA,CANDIDATE);
 const lookup=new Map(EXPORT.groups.filter(g=>g.split==='feasibility').flatMap(g=>g.teams.flatMap(t=>t.variants.map(v=>[v.sha256,v]))));
 const data=z.gunzipSync(fs.readFileSync(input)).toString().trim().split('\n').map(JSON.parse),groups=new Map();for(const r of data.filter(r=>r.kind==='frame')){const x=groups.get(r.meta.case)||[];x.push(r);groups.set(r.meta.case,x);}
 const stops=data.filter(r=>r.kind==='stop');assert.equal(stops.length,64);
 fs.mkdirSync(out,{recursive:false});fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({schema:'md-general-own-history-fresh-parity-v1',native:CANDIDATE,actorSha:ASHA,viewSha:sha(fs.readFileSync(input)),frameCount:data.filter(r=>r.kind==='frame').length,stops,policies:['actor','independent','fixed scripted forced'],budgetMs:3000,scope:'fresh all-phase Rust/JS mechanical own histories to first T4, only frozen prefix continuation; no compared action applied or outcome label',source:Object.fromEntries(['own-history.cjs','project.cjs','rank.cjs','replacement.cjs','fresh-history-views.py','fresh-parity.cjs'].map(f=>[f,sha(fs.readFileSync(path.join(__dirname,f)))]))}));
 let counter=0;
 for(const [j,rows] of groups){
  const meta=rows[0].meta,teams=meta.pair.map(h=>owner.sim.Teams.import(lookup.get(h).paste)),b=new owner.sim.Battle({formatid:FORMAT,p1:{name:'p1',team:teams[0]},p2:{name:'p2',team:teams[1]},seed:meta.seed,send(){}});
  let at=0,attempted=[];
  try{
   for(const r of rows){
    const f=path.join(out,String(counter).padStart(4,'0')+'.json');fs.closeSync(fs.openSync(f+'.started','wx'));counter++;let result;
    try{
     assert.deepEqual(r.meta.pair,meta.pair);assert.deepEqual(r.meta.seed,meta.seed);
     assert.deepEqual(r.meta.attempts.slice(0,at),attempted);
     for(const phase of r.meta.attempts.slice(at)){
      for(const a of phase)assert.equal(b.choose(b.sides[a.seat].id,a.cmd),a.kind==='accepted');
      attempted.push(phase);at++;
     }
     const i=r.seat,frame=r.frame,publicLines=lines(b),ownTeam=frame.ownRegistration,req=ownRequest(b.sides[i].activeRequest,i),legal=menu(req),before=JSON.stringify(b.toJSON());
     assert.deepEqual(previewPrefix(publicLines),frame.publicPrefix);assert.deepEqual(normalizedUnknown(req),normalizedUnknown(frame.ownRequest));assert.deepEqual(legal,r.menu);
     const compact={case:j,group:meta.group,seat:i,turn:r.meta.turn,phaseIndex:r.meta.phaseIndex,phase:r.meta.phase,viewHash:sha(JSON.stringify(frame)),rawMenu:legal.length};
     if(r.meta.phase==='forced'){
      const {pub,swallowed}=boardState(owner,publicLines,ownTeam,i),direct=S.choose(b,i,legal,policyBoard(pub,swallowed));
      let detached=null,unsupported=null;try{detached=detachedReplacement(owner,frame);}catch(e){unsupported=e.message;}
      assert.ok(legal.includes(direct));assert.ok(!detached||legal.includes(detached));
      result={...compact,ok:true,forced:{direct,detached,parity:direct===detached,unsupported}};
     }else{
      let sampleParity=false,projectionError=null,differences=[],historyTelemetry=null;
      try{const d=project(owner,frame,r.meta.phaseIndex+1),ref=buildSample({b,i,ownTeam,revision:r.meta.phaseIndex+1,lines:publicLines});historyTelemetry=d.historyTelemetry??null;differences=[...diff(d.sample.scenario,ref.sample?.scenario,'scenario'),...diff(d.sample.ledger,ref.sample?.ledger,'ledger')];assert.deepEqual(d.legal,legal);sampleParity=differences.length===0&&!ref.unsupported;}
      catch(e){projectionError=e.message.slice(0,600);}
      const q={owner,b,i,ownTeam,publicLines,revision:r.meta.phaseIndex+1,legal,deadlineMs:3000},results=[];
      for(const policy of ['actor','independent']){
       const direct=()=>policy==='actor'?A.rank(q):I.rank(q),detached=()=>D.rank({owner,frame,revision:r.meta.phaseIndex+1,policy,deadlineMs:3000,maxChoose:480});
       let a,d;if((j+i+r.meta.phaseIndex)%2){d=detached();a=direct();}else{a=direct();d=detached();}
       assert.ok(!a.chosen||legal.includes(a.chosen));assert.ok(!d.chosen||legal.includes(d.chosen));
       results.push({policy,direct:a,detached:d,parity:a.chosen===d.chosen&&a.status===d.status});
      }
      result={...compact,ok:true,sampleParity,projectionError,differences,historyTelemetry,rows:results};
     }
     assert.equal(JSON.stringify(b.toJSON()),before);
    }catch(e){result={case:j,group:meta.group,seat:r.seat,turn:r.meta.turn,phase:r.meta.phase,ok:false,error:e.stack};}
    fs.writeFileSync(f,JSON.stringify(result)+'\n',{flag:'wx'});
    console.log(counter,j,r.meta.turn,r.meta.phase,result.ok?result.forced?String(result.forced.parity):String(result.sampleParity)+' '+result.rows.filter(x=>x.parity).length+'/2 '+(result.projectionError||result.differences.map(d=>d.field).join(',')):result.error.slice(0,100));
   }
  }finally{b.destroy();}
 }
}
if(require.main===module)main();
