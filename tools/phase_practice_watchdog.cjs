'use strict';
const {performance}=require('node:perf_hooks');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const PHASES=['worker_enter','world_build_start','world_build_end','legal_start','legal_end','actor_start','actor_end','ranking_start','ranking_end','transition_start','transition_end','first_native_call','first_progress','worker_return'];
class PhaseWatchdog extends ClockWatchdog{
 constructor({profile='stock',policyModule=require.resolve('./phase_practice_policy.cjs'),...opts}={}){
  super({policyModule,...opts});this.profile=profile;this.last=null;
 }
 decide(args){
  const phaseBuffer=new SharedArrayBuffer(PHASES.length*8),started=args.decisionStartedAt;
  this.last=null;
  return super.decide({...args,options:{...args.options,profile:this.profile,phaseBuffer,decisionStart:started}})
   .then(result=>({...result,phase_snapshot:this.last}));
 }
 _finish(d,reason,opts={}){
  if(this.pending!==d)return;
  const rec=d.record,buf=d.options.phaseBuffer,values=buf?new Int32Array(buf):null;
  const rel=t=>Number.isFinite(t)?t-d.startedAt:null;
  this.last={worker_spawn_ms:rel(rec?.startedAt),worker_online_ms:rel(rec?.onlineAt),worker_ready_at_ms:rel(rec?.readyAt),
    cutoff_snapshot_ms:rel(performance.now()),worker_phases:values?Object.fromEntries(PHASES.map((name,i)=>{
     const first=Atomics.load(values,i*2),last=Atomics.load(values,i*2+1);
     return [name,first?{first: first/1000,last:last/1000}:null];
    })):null};
  return super._finish(d,reason,opts);
 }
}
module.exports={PhaseWatchdog,PHASES};
