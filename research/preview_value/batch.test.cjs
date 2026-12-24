'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./features.cjs'),N=require('./native-stats.cjs'),G=require('../preview_breadth/game-request.cjs'),P=require('../preview_terminal_dag/panel.json');
test('pure batch memoization is exactly equivalent under both source worlds, all 15 identities, raw order and provider variations; no mutable/Battle input',()=>{const n=N.open();try{
 const a=P.groups[0].variants[0],b=P.groups[1],prep=F.prepare({dex:n.dex,statFn:n.stats,ownRegistration:a,publicOpponentSpecies:b.species}),rs=G.rankPlans(b.variants[0],a.map(x=>x.species)),orders=[...new Set(rs.map(x=>G.four(x.order)))].map(i=>rs.find(x=>G.four(x.order)===i).order),plans=G.candidates(G.rankPlans(a,b.species));
 for(let w=0;w<2;w++){const h={kind:'source-linked-hypothesis',registration:b.variants[w],sourceRefs:b.species},batch=prep.world(h);for(const f of orders)for(const provider of ['actor','independent']){const q={candidate:plans[1],anchor:plans[0],opponentOrder:f,provider};assert.deepEqual(batch.features(q),F.features({...q,dex:n.dex,statFn:n.stats,ownRegistration:a,publicOpponentSpecies:b.species,hypothetical:h}));}assert.equal(batch.structuralRows(),30);}
 assert.throws(()=>F.prepare({dex:n.dex,statFn:n.stats,ownRegistration:a,publicOpponentSpecies:b.species,hidden:true}));}finally{n.close();}
});
