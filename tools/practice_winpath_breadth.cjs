'use strict';
// New nomination only. Preserve the old evaluator, worker contract, incumbent,
// deadline and confirmation thresholds. No move-name veto or Protect reward.
const {runWithNominees}=require('./practice_winpath_policy.cjs');
const {nativeLegal}=require('./practice_progress_policy.cjs');
const {rankPairs}=require('./strategy_eval.cjs');
function broader(b,anchor){
 const legal=nativeLegal(b,0);if(legal.length<=8)return [...new Set([anchor,...legal])];
 const valid=new Set(legal),styles=['aggressive','heuristic','defensive'].map(k=>rankPairs(b,b.p1,k).map(r=>r.choice).filter(c=>valid.has(c)));
 return require('../src/python/kirlia/simulator/move-breadth.cjs').broaden(b,anchor,legal,styles);
}
const runPolicy=(...args)=>runWithNominees(broader,...args);
module.exports={runPolicy,broader};
