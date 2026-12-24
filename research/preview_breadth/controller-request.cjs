'use strict';
const {performance}=require('node:perf_hooks'),{ClockWatchdog}=require('../../tools/clock_watchdog.cjs'),G=require('./game-request.cjs'),{trainingHash}=require('./race-request.cjs');
const legal=/^[1-6]{4}$/;const valid=o=>legal.test(o)&&new Set(o).size===4;
async function start(){const w=new ClockWatchdog({policyModule:require.resolve('./race-request.cjs')});const warm=await w.warm();return {warm,close:()=>w.close(),async choose(ownTeam,foeSpecies,rev,budget,{onFirst}={}){
 if(![3000,18000].includes(budget))throw Error('unlocked preview budget');
 const t=performance.now(),ranks=G.rankPlans(ownTeam,foeSpecies),anchor=ranks[0].order,firstMs=performance.now()-t,all=new Set(G.rawOrders(ranks));if(!valid(anchor)||!all.has(anchor))throw Error('malformed stock order');onFirst?.({revision:rev,order:anchor,firstMs});
 // The stock action is returned to the observer immediately; parent owns the
 // absolute clock and validates every new order, never waiting on cleanup.
 const state={anchor,order:anchor,firstMs,stats:null,complete:false},res=await w.decide({request:{ownTeam,foeSpecies,anchor,trainingHash},arm:'preview-breadth-scripted',stateRevision:rev,decisionStartedAt:t,deadlineAt:t+budget-50,legal:[...all],fallback:anchor,options:{maxChoose:budget===3000?480:2880,softMs:budget-180},map:actions=>actions[0]?.order,onIncumbent(e){
  if(e.state_revision!==rev||!w.isCurrent(rev)||performance.now()>=t+budget-50)return;state.stats=e.incumbent.stats;state.reason=e.incumbent.reason;if(e.incumbent.complete&&valid(e.choice)&&all.has(e.choice)){state.order=e.choice;state.complete=true;}
 }});
 state.nodes=res.nodes_observed_at_cutoff;state.lowerBound=res.node_count_lower_bound;state.parentTimeout=res.timed_out;state.finalMs=performance.now()-t;state.changed=state.order!==anchor;return state;
 }};}
module.exports={start};
