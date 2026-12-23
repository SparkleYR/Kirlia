'use strict';
// Offline ablation only. The two lean arms differ solely in the provider of
// own action ranks (including the first incumbent). No permanent mutation.
const manual=require('../src/python/kirlia/simulator/manual-policy.cjs');
const {rankPairs}=require('./strategy_eval.cjs');
const lean=require('./practice_lean_reply_search.cjs');
const standard=require('./clock_policy.cjs');
function heuristicRanks(_owner,b,legal){
 const ok=new Set(legal),ranks=new Map();
 for(const r of rankPairs(b,b.p1,'heuristic'))if(ok.has(r.choice)&&!ranks.has(r.choice))ranks.set(r.choice,-ranks.size);
 // Some reduced board shapes have no paired rank. Retain all actually legal
 // inputs as deterministic tail candidates, never make up a pass or target.
 for(const c of [...ok].sort())if(!ranks.has(c))ranks.set(c,-ranks.size);
 return ranks;
}
function runPolicy(req,arm,emit,options){
 if(arm==='actor'||arm==='independent')return standard.runPolicy(req,arm,emit,options);
 if(!['lean-actor','lean-search'].includes(arm))throw Error('Unknown offline arm');
 const original=manual.actionWeights;
 try {
  if(arm==='lean-search')manual.actionWeights=heuristicRanks;
  const mark=u=>arm==='lean-search'&&u?.stage==='actor'?{...u,stage:'heuristic',policy:false}:u;
  return mark(lean.runPolicy(req,'staged',u=>emit(mark(u)),options));
 }finally{manual.actionWeights=original;}
}
module.exports={runPolicy,heuristicRanks};
