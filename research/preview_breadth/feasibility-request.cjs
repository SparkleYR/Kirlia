'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks'),P=require('./panel.json'),G=require('./game-request.cjs'),C=require('./controller-request.cjs');
async function main(){const out=process.argv[2],p=P.groups.filter(g=>g.partition==='feasibility');assert.equal(p.length,2);const rows=[],session=await C.start();let rev=0;
 try{
 for(const [i,row] of p.entries())for(const variant of [0,2])for(const budget of [3000,18000]){let first=null;const r=await session.choose(row.variants[variant],p[1-i].species,++rev,budget,{onFirst:e=>{assert(!first);first=e;}});assert(first&&first.order===r.anchor&&first.revision===rev);assert(G.rawOrders(G.rankPlans(row.variants[variant],p[1-i].species)).includes(r.order));assert(r.nodes<=(budget===3000?480:2880));
 rows.push({i,variant,budget,record:r});console.log(JSON.stringify({i,variant,budget,screen:r.stats?.screen.length??0,pairs:r.stats?.confirmation.length??0,reason:r.reason,ms:r.finalMs,nodes:r.nodes}));}
 }finally{await session.close();}
 fs.writeFileSync(out,JSON.stringify({warm:session.warm,rows},null,2)+'\n',{flag:'wx'});
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
