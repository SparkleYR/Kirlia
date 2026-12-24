'use strict';
// Dedicated corrected-native worker. Receives only a public-derived sample,
// acting registration and spectator prefix. No authoritative Battle, opponent
// request/team, original RNG, or external file inputs.
const {parentPort,workerData}=require('node:worker_threads'),U=require('../meta_ui_next/runtime.cjs'),F=require('../md_rule_audit/flashfire_adapter.cjs'),{qualify}=require('./actor-fireboost.cjs'),{actionWeights}=require('../../src/python/kirlia/simulator/manual-policy.cjs'),{actions,key,privateWorldBoard}=require('../../tools/recovery_actions.cjs');
if(workerData?.kind!=='kirlia-7aa-offline-actor'||!parentPort)throw Error('Owned offline worker only');
const owner=U.runtime();qualify(owner);
function score(q){
 if(q.nativeRevision!==U.PIN||![0,1].includes(q.seat)||!Number.isSafeInteger(q.revision)||!Array.isArray(q.publicLines)||!Array.isArray(q.ownTeam)||q.ownTeam.length!==6||!q.sample?.scenario||!q.sample?.ledger||!Number.isFinite(q.deadlineAt)||q.publicLines.some(x=>typeof x!=='string'||/^\|(?:split|request|choice|sideupdate)\|/.test(x)))throw Error('Invalid corrected public actor request');
 const begin=performance.now();if(begin>=q.deadlineAt)throw Error('deadline');
 const {sample,seat,ownTeam,publicLines}=q,n=F.normalize(publicLines),v=F.reduce(owner.sim.Dex.mod('champions'),n.lines,seat,ownTeam),boostProofs=[];
 if(n.issues.length||v.issues.length)throw Error('unsupported Fire Boost public reconstruction');
 for(const [relative,actual] of [['own','p'+(seat+1)],['opponent','p'+(2-seat)]]){
  for(const [species,row] of Object.entries(sample.ledger.pokemon[relative]||{})){
   const vol={...row.volatiles};delete vol.abilityflashfire;delete vol.flashfire;delete vol.fireboost;
   const proof=v.records[actual]?.[species]?.volatiles?.flashfire;
   if(proof){vol.flashfire=proof;boostProofs.push({side:relative,species,turn:proof.turn});}row.volatiles=vol;
  }
 }
 const b=F.createPosition(owner,sample.scenario,sample.ledger,0);
 try{
  for(const p of boostProofs){const m=b.sides[p.side==='own'?0:1].active.find(x=>x?.species.id===p.species);if(!m?.volatiles.flashfire)throw Error('Witnessed native Fire Boost absent');}
  if(performance.now()>=q.deadlineAt)throw Error('deadline');
  const menu=owner.legal(b,0).filter(c=>sample.scenario.allow_mega?.own||!c.includes('mega')),allowed=new Set(menu),weights=[...actionWeights(owner,b,menu,sample.ledger)].filter(([c,w])=>allowed.has(c)&&Number.isFinite(w)).sort((a,z)=>z[1]-a[1]||a[0].localeCompare(z[0]));
  const slate=[],seen=new Set(),pub=privateWorldBoard(b);
  for(const [cmd] of weights){if(performance.now()>=q.deadlineAt)throw Error('deadline');const semantic=actions(b.p1,cmd,pub);if(!semantic)continue;const k=key(semantic);if(seen.has(k))continue;seen.add(k);slate.push(semantic);if(seen.size>=12)break;}
  return {slate,boostProofs,elapsedMs:performance.now()-begin};
 }finally{b.destroy();}
}
parentPort.on('message',q=>{try{parentPort.postMessage({revision:q.revision,nativeRevision:U.PIN,ok:true,...score(q)});}catch(e){parentPort.postMessage({revision:q?.revision,nativeRevision:U.PIN,ok:false,reason:e.message});}});
