'use strict';
// Separate synchronous research diagnostic to compare this exact worker, not
// a change to frozen actor-visible-request or earlier campaign labels.
const U=require('../meta_ui_next/runtime.cjs'),P=require('../meta_ui_next/request-boundary/phase.cjs'),{score}=require('./effects-sample.cjs'),{qualify}=require('./actor-fireboost.cjs');
const {buildSample,menuPub}=require('../../tools/recovery_projection.cjs'),{menuMap,key}=require('../../tools/recovery_actions.cjs'),{plan,projectionMatches,remapRow}=require('../../tools/recovery_slot_remap.cjs');
function rank(q){
 const start=performance.now(),{owner,b,i,ownTeam,publicLines,deadlineMs=3000,revision}=q;
 if(owner.runtime.revision!==U.PIN||!(b instanceof owner.sim.Battle)||![0,1].includes(i)||!Number.isFinite(deadlineMs)||deadlineMs<=0)throw Error('Exact corrected owned native actor required');
 if(JSON.stringify(U.publicLines(b))!==JSON.stringify(publicLines))throw Error('Stale or non-native public prefix rejected');
 const {request,legal}=P.options(b,i);
 if(q.legal&&JSON.stringify([...q.legal].sort())!==JSON.stringify(legal))throw Error('Own visible raw request menu required; oracle subset rejected');
 const end=(reason,chosen=null,extra={})=>({revision,chosen,status:chosen?'computed':'fallback',reason,elapsedMs:performance.now()-start,...extra});
 let clone;
 try{
  qualify(owner);clone=owner.clone(b);P.applyVisibleRequest(clone,i,request);
  const {sample,pub,unsupported}=buildSample({b:clone,i,ownTeam,revision,lines:publicLines});
  if(!sample||unsupported)return end('unsupported public reconstruction: '+(unsupported||'unknown'));
  const result=score(owner,{sample,seat:i,ownTeam,publicLines,deadlineAt:start+deadlineMs});
  const side=clone.sides[i],menu=menuMap(side,legal,menuPub(side,pub)),repair=plan(side,legal,pub),req={scenarios:[sample.scenario],ledger:sample.ledger};
  for(const a of result.slate){
   if(performance.now()-start>=deadlineMs)return end('deadline');
   let cmd=menu.get(key(a));if(!cmd&&repair&&projectionMatches(req,repair))cmd=remapRow(a,repair,req)?.choice||null;
   if(cmd&&legal.includes(cmd))return end('frozen actor corrected public effects projection',cmd,{typeProofs:result.typeProofs,bindingProofs:result.bindingProofs,boostProofs:result.boostProofs});
  }
  return end('no mapped legal ranked action');
 }catch(e){return end(e.message);}finally{clone?.destroy();}
}
module.exports={rank};
