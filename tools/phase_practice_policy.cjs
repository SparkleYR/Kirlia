'use strict';
// Offline simulator experiment worker only. Phase clocks are shared data
// (relative to parent decision start), never commands or battle state.
const {performance}=require('node:perf_hooks');
const live=require('../src/python/kirlia/simulator/live-model.cjs');
const engine=require('./strategy_eval.cjs');
const manual=require('../src/python/kirlia/simulator/manual-policy.cjs');
const PHASES=['worker_enter','world_build_start','world_build_end','legal_start','legal_end','actor_start','actor_end','ranking_start','ranking_end','transition_start','transition_end','first_native_call','first_progress','worker_return'];
let current=null,startAt=0;
function mark(name){
 if(!current)return;
 const i=PHASES.indexOf(name)*2;
 if(i<0)return;
 const ms=Math.max(1,Math.round((performance.now()-startAt)*1000));
 Atomics.compareExchange(current,i,0,ms);
 Atomics.store(current,i+1,ms);
}
function wrap(obj,key,phase){
 const old=obj[key];obj[key]=function(...args){
  mark(phase+'_start');try{return old.apply(this,args);}finally{mark(phase+'_end');}
 };
}
wrap(live,'createPosition','world_build');
wrap(engine.owner,'legal','legal');
wrap(manual,'actionWeights','actor');
wrap(engine,'rankPairs','ranking');
wrap(engine.owner,'advanceBattle','transition');
const stock=require('./clock_policy.cjs');
const expanded=require('./practice_reply_search.cjs');
const {pick}=require('./bench_live_controllers.cjs');
function runPolicy(request,arm,emit,options={}){
 const {phaseBuffer,decisionStart,profile}=options;
 current=phaseBuffer instanceof SharedArrayBuffer?new Int32Array(phaseBuffer):null;startAt=decisionStart;
 mark('worker_enter');
 const publish=u=>{mark('first_progress');emit(u);};
 const notify=()=>{mark('first_native_call');options.onNode?.();};
 try{
  if(arm==='defensive'||arm==='independent'){
   // pick() consumes a single PUBLIC projected scenario and a legal native
   // simulator. Instrument its actual choose calls; no opposing true sheet.
   const proto=engine.sim.Battle.prototype,old=proto.choose;
   proto.choose=function(...args){notify();return old.apply(this,args);};
   try{
    const result=pick(request,arm,options.maxChoose),u={...result,stage:arm};
    if(u.actions)publish(u);
    return u;
   }finally{proto.choose=old;}
  }
  return (profile==='lean'||profile==='expanded'?expanded:stock).runPolicy(request,arm,publish,{...options,onNode:notify,lean:profile==='lean'});
 }finally{mark('worker_return');current=null;}
}
module.exports={runPolicy,PHASES};
