'use strict';
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path'),assert=require('node:assert/strict'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const {runtime}=require('../meta_independent_next/qualify.cjs'),{CANDIDATE,FORMAT}=require('../native_migration/runtime.cjs'),{menu,ownRequest}=require('../meta_independent_next/raw-menu.cjs'),{buildSample}=require('../../tools/recovery_projection.cjs'),I=require('../meta_independent_next/independent.cjs'),D=require('./rank-history-replacement.cjs'),{project}=require('./project-history-replacement.cjs'),{previewPrefix}=require('../meta_detached_t1/project.cjs');
const EXPORT=require('../meta_regret_early/team-exports.json'),ASHA='3bf59e6bbdc9ceb03c730b85e5a6b1afb0e25d63d38278876f28f65ab069d4e9';
function diff(a,b,key='',out=[]){
 if(Object.is(a,b))return out;
 if(a===null||b===null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b)){out.push({field:key,detached:a,direct:b});return out;}
 for(const k of new Set([...Object.keys(a),...Object.keys(b)])){if(out.length>=30)break;diff(a[k],b[k],key+'.'+k,out);}return out;
}
function main(){
 const [input,out]=process.argv.slice(2),file=path.resolve(process.env.KIRLIA_VISIBLE_ACTOR);assert.equal(sha(fs.readFileSync(file)),ASHA);const A=require(file),{owner,lines}=runtime(process.env.KIRLIA_7AA,CANDIDATE);
 const lookup=new Map(EXPORT.groups.filter(g=>g.split==='feasibility').flatMap(g=>g.teams.flatMap(t=>t.variants.map(v=>[v.sha256,v]))));
 const views=z.gunzipSync(fs.readFileSync(input)).toString().trim().split('\n').map(JSON.parse),groups=new Map();for(const v of views){const x=groups.get(v.meta.case)||[];x.push(v);groups.set(v.meta.case,x);}
 assert.equal(groups.size,64);
 fs.mkdirSync(out,{recursive:false});fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({schema:'md-detached-t2-replacement-parity-v2',native:CANDIDATE,actorSha:ASHA,viewSha:sha(fs.readFileSync(input)),plannedPairs:64,policies:['actor','independent'],budgetMs:3000,scope:'only initial T2 natural move history, no future root applied/outcome',source:Object.fromEntries(['project-history-replacement.cjs','rank-history-replacement.cjs','t2-snapshots.py','t2-parity-replacement.cjs'].map(f=>[f,sha(fs.readFileSync(path.join(__dirname,f)))]))}));
 for(const [j,pair] of groups){
  const meta=pair[0].meta;
  if(pair.length!==2||pair.some(r=>!r.ok)){for(let i=0;i<2;i++)fs.writeFileSync(path.join(out,String(j*2+i).padStart(3,'0')+'.json'),JSON.stringify({meta,seat:i,ok:false,error:'no exact T2 mechanical snapshot'})+'\n',{flag:'wx'});continue;}
  assert.deepEqual(pair[1].meta,meta);const teams=meta.pair.map(h=>owner.sim.Teams.import(lookup.get(h).paste)),b=new owner.sim.Battle({formatid:FORMAT,p1:{name:'p1',team:teams[0]},p2:{name:'p2',team:teams[1]},seed:meta.seed,send(){}});
  try{
   for(const phase of meta.attempts)for(const a of phase)assert.equal(b.choose(b.sides[a.seat].id,a.cmd),a.kind==='accepted');
   for(const r of pair){
    const f=path.join(out,String(j*2+r.seat).padStart(3,'0')+'.json');fs.closeSync(fs.openSync(f+'.started','wx'));let result;
    try{
     const i=r.seat,frame=r.frame,publicLines=lines(b),ownTeam=frame.ownRegistration,req=ownRequest(b.sides[i].activeRequest,i),legal=menu(req);
     assert.deepEqual(previewPrefix(publicLines),frame.publicPrefix);const normalizedUnknown=x=>{const q=structuredClone(x);for(const slot of q.active||[])for(const m of slot?.moves||[])for(const k of ['pp','maxpp','target'])if(m[k]===undefined)m[k]=null;return q;};
     assert.deepEqual(normalizedUnknown(req),normalizedUnknown(frame.ownRequest));assert.deepEqual(legal,r.menu);
     let sampleParity=false,projectionError=null,differences=[];
     try{const d=project(owner,frame,2),ref=buildSample({b,i,ownTeam,revision:2,lines:publicLines});differences=[...diff(d.sample.scenario,ref.sample?.scenario,'scenario'),...diff(d.sample.ledger,ref.sample?.ledger,'ledger')];assert.deepEqual(d.legal,legal);sampleParity=differences.length===0&&!ref.unsupported;}
     catch(e){projectionError=e.message.slice(0,600);}
     const before=JSON.stringify(b.toJSON()),q={owner,b,i,ownTeam,publicLines,revision:2,legal,deadlineMs:3000},rows=[];
     for(const policy of ['actor','independent']){
      const direct=()=>policy==='actor'?A.rank(q):I.rank(q),detached=()=>D.rank({owner,frame,revision:2,policy,deadlineMs:3000,maxChoose:480});
      let a,d;if((j+i)%2){d=detached();a=direct();}else{a=direct();d=detached();}
      assert.equal(JSON.stringify(b.toJSON()),before);assert.ok(!a.chosen||legal.includes(a.chosen));assert.ok(!d.chosen||r.menu.includes(d.chosen));
      rows.push({policy,direct:a,detached:d,parity:a.chosen===d.chosen&&a.status===d.status});
     }
     result={meta,seat:i,ok:true,viewHash:sha(JSON.stringify(frame)),rawMenu:legal.length,sampleParity,projectionError,differences,rows};
    }catch(e){result={meta,seat:r.seat,ok:false,error:e.stack};}
    fs.writeFileSync(f,JSON.stringify(result)+'\n',{flag:'wx'});console.log(j*2+r.seat,result.ok?String(result.sampleParity)+' '+result.rows.filter(x=>x.parity).length+'/2 '+(result.projectionError||result.differences.map(d=>d.field).join(',')):result.error.slice(0,100));
   }
  }finally{b.destroy();}
 }
}
if(require.main===module)main();
