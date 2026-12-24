'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),G=require('./game.cjs'),C=require('./controller.cjs'),P=require('./panel.json').groups.filter(x=>x.partition==='feasibility');
async function main(){const rows=[],session=await C.start();let revision=0;
 try{for(const [i,r] of P.entries())for(const v of [0,2])for(const budget of [3000,18000]){let first=null;const foe=P[(i+1)%P.length],rec=await session.choose(r.variants[v],foe.species,++revision,budget,{onFirst:e=>{assert(!first);first=e;}});assert(first?.order===rec.anchor&&first.revision===revision);assert(rec.nodes<=(budget===3000?480:2880));assert(G.rawOrders(G.rankPlans(r.variants[v],foe.species)).includes(rec.order));rows.push({i,v,budget,record:rec});console.log(JSON.stringify({i,v,budget,sentinel:rec.stats?.sentinel?.length,expand:rec.stats?.expansion?.length,visited:rec.stats?.identityVisited?.length,dag:rec.stats?.dag,reason:rec.reason,nodes:rec.nodes,ms:rec.finalMs}));}}
 finally{await session.close();}fs.writeFileSync(process.argv[2],JSON.stringify({warm:session.warm,rows},null,2)+'\n',{flag:'wx'});}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
