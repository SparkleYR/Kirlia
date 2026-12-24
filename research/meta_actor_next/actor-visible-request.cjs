'use strict';
// Newly versioned synchronous research adapter. Historical actor-fireboost
// accepted an oracle-probed legal mask; this entrypoint never does.
const U=require('../meta_ui_next/runtime.cjs'),R=require('./actor-fireboost.cjs'),P=require('../meta_ui_next/request-boundary/phase.cjs');
function rank(q){
 const start=performance.now(),{owner,b,i,publicLines,deadlineMs=3000}=q;
 if(owner.runtime.revision!==U.PIN||!(b instanceof owner.sim.Battle)||![0,1].includes(i)||!Number.isFinite(deadlineMs)||deadlineMs<=0)throw Error('Exact corrected owned native actor required');
 if(JSON.stringify(U.publicLines(b))!==JSON.stringify(publicLines))throw Error('Stale or non-native public prefix rejected');
 const {request,legal}=P.options(b,i);
 if(q.legal&&JSON.stringify([...q.legal].sort())!==JSON.stringify(legal))throw Error('Public raw request menu required; no authoritative oracle subset');
 const clone=owner.clone(b);
 try{
  P.applyVisibleRequest(clone,i,request);
  const remaining=deadlineMs-(performance.now()-start);
  if(remaining<=0)return {revision:q.revision,status:'fallback',chosen:null,reason:'visible request preparation deadline',elapsedMs:performance.now()-start};
  const result=R.rank({...q,b:clone,legal,deadlineMs:remaining});
  const elapsedMs=performance.now()-start;
  if(elapsedMs>=deadlineMs&&result.chosen)return {...result,chosen:null,status:'fallback',reason:'visible request decision deadline',elapsedMs};
  return {...result,elapsedMs};
 }finally{clone.destroy();}
}
module.exports={rank,qualify:R.qualify};
