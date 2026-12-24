'use strict';
// Feature cost only. No outcome archive read, competitive labels, or model fit.
const {performance}=require('node:perf_hooks'),F=require('./features.cjs'),N=require('./native-stats.cjs'),G=require('../preview_breadth/game-request.cjs'),P=require('../preview_terminal_dag/panel.json');
const N0=N.open();try{
 const a=P.groups[0].variants[0],b=P.groups[1],plans=G.candidates(G.rankPlans(a,b.species)),anchor=plans[0],raw=G.rankPlans(b.variants[0],a.map(x=>x.species)),identities=[...new Set(raw.map(x=>G.four(x.order)))],rows=[];
 const start=performance.now(),prepared=F.prepare({dex:N0.dex,statFn:N0.stats,ownRegistration:a,publicOpponentSpecies:b.species});for(let w=0;w<2;w++){const batch=prepared.world({kind:'source-linked-hypothesis',registration:b.variants[w],sourceRefs:b.species});for(const f of identities){const rr=raw.filter(x=>G.four(x.order)===f),o=[rr[0].order,rr.find(x=>G.lead(x.order)!==G.lead(rr[0].order)).order];for(const opponentOrder of o)for(const candidate of plans.slice(1))for(const provider of ['actor','independent']){
  const t=performance.now(),z=batch.features({anchor,candidate,opponentOrder,provider});rows.push({ms:performance.now()-t,hash:z.featureHash,n:z.x.length});}}}
 const times=rows.map(x=>x.ms).sort((a,b)=>a-b);
 console.log(JSON.stringify({label:'batched pure structural feature construction on previously known synthetic structures; no labels/outcomes, no policy strength or product latency',native:N0.revision,allContexts:rows.length,featureCount:rows[0].n,featureHash:rows[0].hash,uniqueSchema:new Set(rows.map(r=>r.hash)).size,totalMs:performance.now()-start,p50Ms:times[Math.floor(times.length/2)],p95Ms:times[Math.ceil(.95*times.length)-1]},null,2));
}finally{N0.close();}
