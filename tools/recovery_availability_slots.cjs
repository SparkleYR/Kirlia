'use strict';
// Standalone experiment only: keep cold generations that never received a
// position progressing across a turn cut-off; isolate seed and verification.
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {performance}=require('node:perf_hooks');
const now=()=>performance.now();
async function within(promise,ms){
 if(!Number.isFinite(ms)||ms<=0)return {timeout:true};let timer;
 try{return await Promise.race([Promise.resolve(promise).then(value=>({ok:true,value}),error=>({error})),new Promise(r=>{timer=setTimeout(()=>r({timeout:true}),Math.ceil(ms));})]);}
 finally{clearTimeout(timer);}
}
class StableSlot extends ClockWatchdog{
 constructor({slot='actor',closeTimeoutMs=30000,closeGraceMs=10000,...opts}={}){
  super(opts);this.slot=slot;this.closeTimeoutMs=closeTimeoutMs;this.closeGraceMs=closeGraceMs;
  this.setupTimeouts=0;this.retirements=0;this.preservedCold=0;this.runningRetired=0;this.closePromise=null;
 }
 _spawn(){
  const r=super._spawn();r.everPosted=false;
  r.initAlarm=setTimeout(()=>{if(this.record===r&&!r.retired&&!r.ready){this.setupTimeouts++;this._failed(r,Error('Stable slot initialization deadline'));}},this.startupTimeoutMs);
  return r;
 }
 _message(record,m){if(m.kind==='ready')clearTimeout(record.initAlarm);return super._message(record,m);}
 _retire(record){
  if(!record||record.retired)return this.retiring;
  clearTimeout(record.initAlarm);this.retirements++;
  const p=super._retire(record);p.then(()=>{this.retirements--;},()=>{this.retirements--;});return p;
 }
 _dispatch(d,record){
  // Base dispatch always checks parent state/cutoff before posting. A
  // successful post is observable synchronously; never preserve send errors.
  super._dispatch(d,record);
  if(this.pending===d&&d.dispatchedAt!=null){d.inputPosted=true;record.everPosted=true;}
 }
 _finish(d,reason,opts={}){
  if(this.pending!==d)return;
  const r=d.record,attempted=d.dispatchedAt!=null,posted=d.inputPosted===true;
  const healthy=r&&this.record===r&&!r.retired&&!this.retirementError&&(r.ready||now()-r.startedAt<this.startupTimeoutMs);
  const preserve=!!(opts.retire&&!attempted&&!posted&&healthy&&['timeout','stale_state'].includes(reason));
  const cold=!!(preserve&&!r.ready),running=!!(opts.retire&&posted&&!preserve);
  if(cold)this.preservedCold++;if(running)this.runningRetired++;
  const resolve=d.resolve;d.resolve=x=>resolve({...x,stable_slot:this.slot,input_posted:posted,dispatch_attempted:attempted,
   predispatch_timeout:!attempted&&['timeout','deadline_already_elapsed'].includes(reason),
   preserved_undispatched:preserve,preserved_cold:cold,running_retired:running,
   workers_started:this.workersStarted,terminations_requested:this.terminationsRequested,
   init_age_ms:r?(r.readyAt??now())-r.startedAt:null,ready_at_return:r?!!r.ready:null,setup_timeouts:this.setupTimeouts});
  return super._finish(d,reason,preserve?{...opts,retire:false}:opts);
 }
 async decide(args){
  const r=await super.decide(args);
  return r.stable_slot?r:{...r,stable_slot:this.slot,input_posted:false,dispatch_attempted:false,predispatch_timeout:false,
   preserved_undispatched:false,preserved_cold:false,running_retired:false,workers_started:this.workersStarted,
   terminations_requested:this.terminationsRequested,init_age_ms:null,ready_at_return:null,setup_timeouts:this.setupTimeouts};
 }
 close(){
  if(this.closePromise)return this.closePromise;
  this.closePromise=this._close();return this.closePromise;
 }
 async _close(){
  const started=now();this.closed=true;
  const result={waited_cold:false,cold_wait_ms:0,cold_ready:false,verified:false};
  if(this.pending){const d=this.pending,r=d.record,idleInit=r&&!r.ready&&!r.everPosted&&d.dispatchedAt==null;this._finish(d,'closed',{retire:!idleInit});}
  const r=this.record;
  if(r&&!r.ready&&!r.everPosted&&!r.retired){
   result.waited_cold=true;const t=now(),remaining=this.startupTimeoutMs-(t-r.startedAt);
   const z=await within(r.readyPromise,Math.min(this.closeGraceMs,remaining));result.cold_wait_ms=now()-t;result.cold_ready=!!(z.ok&&r.ready);
  }
  if(this.record)this._retire(this.record);
  const z=await within(this.retiring,this.closeTimeoutMs);result.ms=now()-started;result.verified=!!z.ok&&!this.retirementError;
  if(!result.verified)throw Error('Stable worker retirement could not be verified within close deadline');
  return result;
 }
}
function empty(reason,stale=false){
 return {choice:null,incumbent:null,stale,reason,completion:{reason},nodes_observed_at_cutoff:0,node_count_lower_bound:false,
  timed_out:false,dispatch_ms:null,worker_cold:false,worker_ready_ms:null,input_posted:false,dispatch_attempted:false,predispatch_timeout:false,
  preserved_undispatched:false,preserved_cold:false,running_retired:false,workers_started:0,terminations_requested:0,init_age_ms:null,ready_at_return:null,setup_timeouts:0};
}
class StableRoutes{
 constructor({policyModule,budget=480,refine=true,actorOptions={},verifierOptions={}}={}){
  if(!Number.isInteger(budget)||budget<2)throw Error('Invalid stable native cap');
  this.budget=budget;this.actor=new StableSlot({policyModule,...actorOptions,slot:'actor'});
  this.verifier=refine?new StableSlot({policyModule,...verifierOptions,slot:'verifier'}):null;
  this.closed=false;this.stateRevision=-1;this.telemetryRows=new Map();this.closePromise=null;
 }
 isCurrent(r){return !this.closed&&r===this.stateRevision;}
 invalidate(r=this.stateRevision+1){
  if(!Number.isSafeInteger(r)||r<0)throw Error('Invalid stable state revision');
  if(r<=this.stateRevision)return {state_revision:this.stateRevision,cancelled:false,ignored:r<this.stateRevision};
  this.stateRevision=r;const a=this.actor.invalidate(r),v=this.verifier?.invalidate(r);
  this.telemetryRows.set(r,{actor:null,verifier:null,pending:false,nodes:0,seed:false,lower:false});
  // Recent rows only: a prior request may finish after invalidation; its
  // captured row cannot modify this or future revision telemetry.
  for(const k of this.telemetryRows.keys())if(k<r-2)this.telemetryRows.delete(k);
  return {state_revision:r,cancelled:a.cancelled||!!v?.cancelled,ignored:false};
 }
 async warm(){
  const actor=await this.actor.warm(),verifier=this.verifier?await this.verifier.warm():null;
  return {actor,verifier};
 }
 async decide(args){
  const r=args.stateRevision;if(!Number.isSafeInteger(r)||r<0)throw Error('Explicit stable routing revision required');
  if(this.closed)throw Error('Stable routes closed');
  if(r<this.stateRevision)return empty('stale_state',true);
  this.invalidate(r);const x=this.telemetryRows.get(r);
  const tag=args.arm==='recovery-seed'?'actor':args.arm==='recovery-verify'?'verifier':null;
  if(!tag)throw Error('Unsupported stable policy route');
  if(x.pending||x[tag])throw Error('Duplicate/overlapping stable revision stage');
  if(tag==='verifier'&&(!this.verifier||!x.seed||x.lower||this.actor.retirements||x.nodes>=this.budget)){
   const z=empty('stable verification not eligible');x.verifier=z;return z;
  }
  const requested=args.options?.maxChoose;
  if(!Number.isInteger(requested)||requested<1||requested>this.budget-x.nodes)throw Error('Stable shared native cap mismatch');
  const target=this[tag],other=tag==='actor'?this.verifier:this.actor;
  x.pending=true;let z;
  try{z=await target.decide({...args,options:{...args.options,maxChoose:requested},
    // Lower layer preserves native legal mapping/deadline/revision. The
    // route adds an additional cross-slot generation fence.
    onIncumbent:args.onIncumbent?e=>{if(this.isCurrent(r))args.onIncumbent(e);}:undefined});}
  finally{x.pending=false;}
  z={...z,other_slot_retiring:!!other?.retirements};
  if(!this.isCurrent(r))return {...z,choice:null,incumbent:null,stale:true,reason:'stale_state'};
  x[tag]=z;x.nodes+=z.nodes_observed_at_cutoff??0;x.lower||=!!z.node_count_lower_bound;
  if(x.nodes>this.budget)throw Error('Stable shared native cap exceeded');
  if(tag==='actor')x.seed=!!z.incumbent&&!z.stale;
  return z;
 }
 telemetry(r){
  const x=this.telemetryRows.get(r),out={};if(!x)return out;
  for(const name of ['actor','verifier']){
   const z=x[name];if(!z)continue;
   for(const k of ['input_posted','dispatch_attempted','predispatch_timeout','preserved_cold','preserved_undispatched','running_retired','workers_started','terminations_requested','init_age_ms','ready_at_return','setup_timeouts','other_slot_retiring'])
    out[name+'_'+k]=z[k]??null;
   out[name+'_native_calls']=z.nodes_observed_at_cutoff;
  }
  return out;
 }
 async drain(){return Promise.all([this.actor.drain(),this.verifier?.drain()]);}
 close(){
  if(this.closePromise)return this.closePromise;
  this.closed=true;this.closePromise=Promise.allSettled([this.actor.close(),this.verifier?.close()]).then(z=>{
   const bad=z.find(a=>a.status==='rejected');if(bad)throw bad.reason;
   return {actor:z[0].value,verifier:z[1].value};
  });return this.closePromise;
 }
}
module.exports={StableSlot,StableRoutes,within};
