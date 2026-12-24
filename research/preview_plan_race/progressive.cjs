'use strict';
// Experimental offline preview adapter, separate from the frozen timing study.
// Stage 0 is published before any asynchronous worker setup. Refinement is
// revision-scoped and cannot be published after the acceptance deadline.
const {Worker}=require('node:worker_threads'),path=require('node:path'),G=require('./game.cjs'),R=require('./race.cjs');
const clock=()=>performance.now();
// Call teardown on a later tick, never on the synchronous delivery stack.
const dispose=w=>{if(w)setImmediate(()=>{try{Promise.resolve(w.terminate()).catch(()=>{});}catch{}});};
function contract(q,budgetMs){
 if(Object.keys(q).sort().join('/')!=='foeSpecies/ownTeam/trainingHash'||!Number.isSafeInteger(budgetMs)||budgetMs<50||budgetMs>18000||!Array.isArray(q.ownTeam)||q.ownTeam.length!==6||!Array.isArray(q.foeSpecies)||q.foeSpecies.length!==6||q.foeSpecies.some(x=>typeof x!=='string')||!/^\w{64}$/.test(q.trainingHash))throw Error('Invalid offline preview request');
}
function verified(r,anchor,plans){
 if(!r||r.anchor!==anchor||r.order===anchor||r.reason!=='confirmation-complete'||r.games!==36||!plans.includes(r.order)||r.contexts?.screen?.length!==4||r.contexts?.confirm?.length!==8)return false;
 const complete=(rows,order,n)=>Array.isArray(rows?.[order])&&rows[order].length===n&&rows[order].every(x=>[0,.5,1].includes(x?.score));
 if(plans.some(order=>!complete(r.screenRows,order,4))||![anchor,r.order].every(order=>complete(r.confirmRows,order,8)))return false;
 return R.acceptable(r.screenRows?.[r.order]||[],r.screenRows?.[anchor]||[],r.contexts.screen,.25)&&R.acceptable(r.confirmRows?.[r.order]||[],r.confirmRows?.[anchor]||[],r.contexts.confirm,.25);
}
class PreviewController{
 constructor({publish=()=>{},worker=options=>new Worker(path.join(__dirname,'race.cjs'),options),now=clock}={}){
  this.publish=publish;this.worker=worker;this.now=now;this.current=null;this.revision=-1;this.closed=false;
 }
 begin(request,revision,budgetMs=18000){
  if(this.closed)throw Error('Offline preview controller is closed');
  if(!Number.isSafeInteger(revision)||revision<=this.revision)throw Error('Stale/non-monotone preview revision');
  this.cancel('superseded');this.revision=revision;
  contract(request,budgetMs);request=structuredClone(request);const begin=this.now(),deadlineAt=begin+budgetMs,ranks=G.rankPlans(request.ownTeam,request.foeSpecies),anchor=ranks[0].order,plans=G.candidates(ranks);
  let resolve;const done=new Promise(r=>{resolve=r;}),state={revision,anchor,begin,deadlineAt,settled:false,resolve,timer:null,worker:null,plans};
  this.current=state;
  // Valid stock anchor is available synchronously, independently of async
  // worker start, deadline and shutdown. Caller can act on it immediately.
  const initial=Object.freeze({revision,order:anchor,stage:'stock-anchor',elapsedMs:this.now()-begin,deadlineAt});
  this.publish(initial);
  if(this.current!==state||state.settled)return {initial,done};
  const finalize=(r,reason)=>{
   if(this.current!==state||state.settled)return;
   let valid=false;try{valid=verified(r,anchor,plans);}catch{}const elapsedMs=this.now()-state.begin,expired=this.now()>=state.deadlineAt;
   const refined=!expired&&valid,result={revision,order:refined?r.order:anchor,stage:refined?'refined':'stock-final',elapsedMs,reason:refined?'confirmation-complete':expired?'deadline':reason};
   // Settle first. A subsequent preview may be requested inside publish().
   Object.freeze(result);state.settled=true;clearTimeout(state.timer);state.resolve(result);this.current=null;
   // No awaited teardown. Do not withhold a legal choice for worker shutdown.
   dispose(state.worker);
   this.publish(result);
  };
  if(this.now()>=deadlineAt){finalize(null,'deadline');return {initial,done};}
  try{
   const worker=this.worker({workerData:{...request,deadlineAt,trainingHash:request.trainingHash}});state.worker=worker;
   worker.on('message',m=>{if(m.type==='complete')finalize(m.result,m.result?.reason||'no-complete-refinement');else if(m.type==='failure')finalize(null,'worker-failure');});
   worker.on('error',()=>finalize(null,'worker-failure'));worker.on('exit',()=>finalize(null,'worker-exited'));
   state.timer=setTimeout(()=>finalize(null,'watchdog'),Math.max(0,deadlineAt-this.now()));
  }catch{finalize(null,'worker-start-failure');}
  return {initial,done};
 }
 cancel(reason='cancelled'){
  const state=this.current;if(!state)return;this.current=null;
  if(state.settled)return;state.settled=true;clearTimeout(state.timer);
  state.resolve({revision:state.revision,reason,stage:'discarded',order:state.anchor});
  dispose(state.worker);
 }
 close(){this.closed=true;this.cancel('closed');}
}
module.exports={PreviewController,verified};
