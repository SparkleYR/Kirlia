'use strict';
// Evaluate actual detached Rust T1 views against exact corrected native JS
// public reference decisions on the same own-visible inputs. Never submits
// nominated root actions or advances beyond T1.
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path'),assert=require('node:assert/strict'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const {runtime}=require('../meta_independent_next/qualify.cjs'),{CANDIDATE,FORMAT}=require('../native_migration/runtime.cjs'),{menu,ownRequest}=require('../meta_independent_next/raw-menu.cjs'),{buildSample}=require('../../tools/recovery_projection.cjs'),I=require('../meta_independent_next/independent.cjs'),D=require('./rank.cjs'),{project,previewPrefix}=require('./project.cjs');
const EXPORT=require('../meta_regret_early/team-exports.json'),ASHA='3bf59e6bbdc9ceb03c730b85e5a6b1afb0e25d63d38278876f28f65ab069d4e9';
const digest=x=>sha(JSON.stringify(x));
function main(){
 const [input,out]=process.argv.slice(2),file=path.resolve(process.env.KIRLIA_VISIBLE_ACTOR);assert.equal(sha(fs.readFileSync(file)),ASHA);const A=require(file),{owner,lines}=runtime(process.env.KIRLIA_7AA,CANDIDATE);
 const lookup=new Map(EXPORT.groups.filter(g=>g.split==='feasibility').flatMap(g=>g.teams.flatMap(t=>t.variants.map(v=>[v.sha256,v]))));
 const views=z.gunzipSync(fs.readFileSync(input)).toString().trim().split('\n').map(JSON.parse);assert.equal(views.length,128);assert.ok(views.every(v=>v.ok));
 fs.mkdirSync(out,{recursive:false});fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({schema:'md-detached-actual-rust-t1-parity-v1',native:CANDIDATE,actorSha:ASHA,viewSha:sha(fs.readFileSync(input)),views:128,policies:['actor','independent'],budgetMs:3000,scope:'exact actual T1 detached Rust own views and matched JS, 64 ordered authorized pairs; no future action execution/outcome',source:Object.fromEntries(['project.cjs','rank.cjs','rust-policy-parity.cjs','rust-snapshots.py'].map(f=>[f,sha(fs.readFileSync(path.join(__dirname,f)))]))}));
 for(let j=0;j<views.length;j+=2){
  const pair=views.slice(j,j+2),meta=pair[0].meta;assert.deepEqual(pair[1].meta,meta);const teams=meta.pair.map(h=>owner.sim.Teams.import(lookup.get(h).paste)),b=new owner.sim.Battle({formatid:FORMAT,p1:{name:'p1',team:teams[0]},p2:{name:'p2',team:teams[1]},seed:meta.seed,send(){}});
  try{
   for(let i=0;i<2;i++)assert.ok(b.choose(b.sides[i].id,meta.preview[i]));
   for(const r of pair){
    const f=path.join(out,String(j+r.seat).padStart(3,'0')+'.json');fs.closeSync(fs.openSync(f+'.started','wx'));
    let result;
    try{
     const i=r.seat,frame=r.frame,publicLines=lines(b),ownTeam=frame.ownRegistration,req=ownRequest(b.sides[i].activeRequest,i),legal=menu(req);
     assert.deepEqual(previewPrefix(publicLines),frame.publicPrefix);assert.deepEqual(req,frame.ownRequest);assert.deepEqual(legal,r.menu);
     let sampleParity=false,projectionError=null;try{const d=project(owner,frame,1),ref=buildSample({b,i,ownTeam,revision:1,lines:publicLines});assert.deepEqual(d.sample.scenario,ref.sample.scenario);assert.deepEqual(d.sample.ledger,ref.sample.ledger);assert.deepEqual(d.legal,legal);sampleParity=true;}catch(e){projectionError=e.message.slice(0,600);}
     const before=JSON.stringify(b.toJSON()),q={owner,b,i,ownTeam,publicLines,revision:1,legal,deadlineMs:3000},rows=[];
     for(const policy of ['actor','independent']){
      const direct=()=>policy==='actor'?A.rank(q):I.rank(q),detached=()=>D.rank({owner,frame,revision:1,policy,deadlineMs:3000,maxChoose:480});
      let a,d;if((j+i)%2){d=detached();a=direct();}else{a=direct();d=detached();}
      assert.equal(JSON.stringify(b.toJSON()),before);assert.ok(!a.chosen||legal.includes(a.chosen));assert.ok(!d.chosen||r.menu.includes(d.chosen));
      rows.push({policy,direct:a,detached:d,parity:a.chosen===d.chosen&&a.status===d.status});
     }
     result={meta,seat:i,ok:true,viewHash:digest(frame),rawMenu:legal.length,sampleParity,projectionError,rows};
    }catch(e){result={meta,seat:r.seat,ok:false,error:e.stack};}
    fs.writeFileSync(f,JSON.stringify(result)+'\n',{flag:'wx'});console.log(j+r.seat,result.ok?String(result.sampleParity)+' '+result.rows.filter(x=>x.parity).length+'/2':result.error.slice(0,100));
   }
  }finally{b.destroy();}
 }
}
if(require.main===module)main();
