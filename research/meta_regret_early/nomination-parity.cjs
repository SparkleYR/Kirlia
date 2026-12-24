'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),z=require('node:zlib'),{CANDIDATE}=require('../native_migration/runtime.cjs'),{runtime,battle,actual}=require('../meta_independent_next/qualify.cjs'),{menu}=require('../meta_independent_next/raw-menu.cjs'),I=require('../meta_independent_next/independent.cjs'),N=require('./independent-nominations.cjs');
function main(){
 const {owner,lines}=runtime(process.env.KIRLIA_7AA,CANDIDATE),receipts=z.gunzipSync(fs.readFileSync(require('node:path').join(__dirname,'../meta_independent_next/evidence/receipts.jsonl.gz'))).toString().trim().split('\n').map(JSON.parse),rows=[];
 for(const r of receipts){
  const teams=actual(owner,r.c),b=battle(owner,r.c,teams);
  try{
   for(const a of r.steps[0].attempts)assert.equal(b.choose(b.sides[a.i].id,a.command),a.accepted);
   for(let i=0;i<2;i++){
    const ownTeam=teams[r.c.swap?1-i:i],publicLines=lines(b),legal=menu(b.sides[i].activeRequest),q={owner,b,i,ownTeam,publicLines,revision:1,legal,deadlineMs:30000},before=JSON.stringify(b.toJSON());
    const old=I.rank(q),alt=N.rank(q);assert.equal(JSON.stringify(b.toJSON()),before);
    const {rankedMapped,...rest}=alt,clean=x=>{const y={...x};delete y.elapsedMs;return y;};assert.deepEqual(clean(rest),clean(old));
    assert.ok(!old.chosen||rankedMapped[0]?.command===old.chosen);
    assert.ok(rankedMapped.every(x=>legal.includes(x.command)&&Number.isFinite(x.score)));
    rows.push({case:r.c,seat:i,chosen:old.chosen,computed:old.status==='computed',rankedMapped:rankedMapped.length,nativeCalls:old.nativeCalls});
   }
  }finally{b.destroy();}
 }
 console.log(JSON.stringify({checks:rows.length,computed:rows.filter(r=>r.computed).length,rows},null,2));
}
if(require.main===module)main();
