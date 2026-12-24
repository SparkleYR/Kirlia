'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),z=require('node:zlib'),path=require('node:path'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const {CANDIDATE}=require('../native_migration/runtime.cjs'),{runtime,battle,actual}=require('../meta_independent_next/qualify.cjs'),{menu,ownRequest}=require('../meta_independent_next/raw-menu.cjs'),I=require('../meta_independent_next/independent.cjs'),D=require('./rank.cjs'),{project,previewPrefix}=require('./project.cjs');
const {buildSample}=require('../../tools/recovery_projection.cjs');
const ASHA='3bf59e6bbdc9ceb03c730b85e5a6b1afb0e25d63d38278876f28f65ab069d4e9';
function actor(){const f=path.resolve(process.env.KIRLIA_VISIBLE_ACTOR);if(sha(fs.readFileSync(f))!==ASHA)throw Error('actor pin drift');return require(f);}
function main(){
 const {owner,lines}=runtime(process.env.KIRLIA_7AA,CANDIDATE),A=actor(),receipts=z.gunzipSync(fs.readFileSync(path.join(__dirname,'../meta_independent_next/evidence/receipts.jsonl.gz'))).toString().trim().split('\n').map(JSON.parse),rows=[];
 for(const r of receipts){
  const team=actual(owner,r.c),teams=r.c.swap?[team[1],team[0]]:team,b=battle(owner,r.c,team);
  try{
   for(const a of r.steps[0].attempts)assert.equal(b.choose(b.sides[a.i].id,a.command),a.accepted);
   for(let i=0;i<2;i++){
    const ownTeam=teams[i],publicLines=lines(b),request=ownRequest(b.sides[i].activeRequest,i),legal=menu(request),frame={seat:i,turn:1,publicPrefix:previewPrefix(publicLines),ownRequest:request,ownRegistration:structuredClone(ownTeam)},q={owner,b,i,ownTeam,publicLines,revision:1,legal,deadlineMs:3000};
    const before=JSON.stringify(b.toJSON());let sampleParity=null,projectionError=null,volatiles=[];
    try{
     const detached=project(owner,frame,1),direct=buildSample({b,i,ownTeam,revision:1,lines:publicLines});
     assert.deepEqual(detached.legal,legal);assert.deepEqual(detached.sample.scenario,direct.sample.scenario);
     const a=detached.sample.ledger,z=direct.sample.ledger;
     // Volatile presence can vary for internal native bookkeeping. Record every
     // difference; never assert an unknown detached volatile exact. For parity
     // require entire ledger equality, else report action parity separately.
     for(const k of Object.keys(z.pokemon.own)){
      const x=Object.keys(a.pokemon.own[k]?.volatiles||{}).sort(),y=Object.keys(z.pokemon.own[k]?.volatiles||{}).sort();if(JSON.stringify(x)!==JSON.stringify(y))volatiles.push({species:k,detached:x,direct:y});
     }
     sampleParity=JSON.stringify(a)===JSON.stringify(z);
    }catch(e){projectionError=e.message.slice(0,350);}
    for(const policy of ['actor','independent']){
     const old=policy==='actor'?A.rank(q):I.rank(q),of=D.rank({owner,frame,revision:1,policy,deadlineMs:3000,maxChoose:480});
     assert.equal(JSON.stringify(b.toJSON()),before);assert.ok(!of.chosen||legal.includes(of.chosen));
     rows.push({case:r.c,seat:i,policy,old:{chosen:old.chosen,status:old.status,mapped:old.mapped,ranked:old.ranked,rows:old.rows,columns:old.columns,comparisons:old.comparisons,elapsedMs:old.elapsedMs,reason:old.reason},detached:of,parity:old.chosen===of.chosen&&old.status===of.status,projectionError,sampleParity,volatiles});
    }
    // Deliberately unavailable slot/future/true-private additions fail closed.
    assert.throws(()=>project(owner,{...frame,opponentRegistration:teams[1-i]},1));assert.throws(()=>project(owner,{...frame,turn:2},1));
   }
  }finally{b.destroy();}
 }
 console.log(JSON.stringify({checks:rows.length,parity:rows.filter(r=>r.parity).length,computedBoth:rows.filter(r=>r.old.status==='computed'&&r.detached.status==='computed').length,strictLedgerEqual:rows.filter(r=>r.sampleParity).length,projectionErrors:rows.filter(r=>r.projectionError).length,rows},null,2));
}
if(require.main===module)main();
