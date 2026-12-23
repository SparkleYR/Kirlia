'use strict';
// Offline blinded comparator. No hidden opposing Side crosses worker boundary.
const {owner,sim,rankPairs}=require('./strategy_eval.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const {actions,privateWorldBoard}=require('./recovery_actions.cjs');
const stock=require('./random_v3_policy.cjs');
function runPolicy(req,arm,emit,options){
 if(arm!=='reference-defensive')return stock.runPolicy(req,arm,emit,options);
 let n=0,b;const proto=sim.Battle.prototype,orig=proto.choose,cap=Error('native ceiling');
 proto.choose=function(...args){if(n>=options.maxChoose)throw cap;n++;options.onNode?.();return orig.apply(this,args);};
 try{
  b=createPosition(owner,req.scenarios[0],req.ledger);
  const legal=new Set(owner.legal(b,0)),c=rankPairs(b,b.p1,'defensive').find(r=>legal.has(r.choice))?.choice;
  if(!c)return {complete:false,nodes:n,reason:'no ranked legal action'};
  const out={stage:'reference-defensive',actions:actions(b.p1,c,privateWorldBoard(b)),nodes:n,complete:true};if(out.actions?.length)emit(out);return out;
 }catch(e){if(e!==cap)throw e;return {complete:false,nodes:n,reason:'native ceiling'};}
 finally{proto.choose=orig;b?.destroy();}
}
module.exports={runPolicy};
