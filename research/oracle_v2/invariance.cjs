'use strict';
// Synthetic predeclared developer roster only. Check every observed inference window
// for authoritative native mutation (including seed) before even terminal divergence.
const {sim}=require('../../tools/strategy_eval.cjs'),m=require('./match.cjs'),{performance}=require('node:perf_hooks'),crypto=require('node:crypto');
const raw=sim.Battle.prototype.choose;let real=null,last=null,intervals=0;
const seal=b=>crypto.createHash('sha256').update(JSON.stringify(b.toJSON())).digest('hex');
sim.Battle.prototype.choose=function(...args){
 if(!real&&!this.deserialized&&this.sides.length===2&&this.sides.some(s=>s.name==='Practice')&&this.sides.some(s=>s.name==='Reference'))real=this;
 if(this!==real)return raw.apply(this,args);
 if(last!==null){if(seal(this)!==last)throw Error('Authoritative game state or PRNG changed between command commitments');intervals++;}
 const ret=raw.apply(this,args);last=seal(this);return ret;
};
(async()=>{try{const r=await m.one(m.smoke);if(!last||intervals<5)throw Error('Empty authoritative canary');console.log(JSON.stringify({synthetic_only:true,authoritative_state_equal_intervals:intervals,command_only_replay:require('./verify_independent.cjs').verify(r)}));}finally{sim.Battle.prototype.choose=raw;}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
