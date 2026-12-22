'use strict';
// Run a whole local simulator battle and print the analysis ONLY after it ends.
// No game capture, connected phone, external state input, or automation.
const path=require('node:path'),{performance}=require('node:perf_hooks');
const {owner,sim,ours,step}=require('./strategy_eval.cjs');
const {DeadlineForecast,decideSide,loadFrozenPanel,warmInput}=require('./bench_clock_games.cjs');
const {PhaseWatchdog}=require('./phase_practice_watchdog.cjs');
const {telemetry}=require('./phase_practice_telemetry.cjs');
const {effective}=require('./practice_projection.cjs');
const {extractChannelMessages}=require('../out/engine/md/upstream/dist/sim/battle.js');
const pinned=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
const root=path.resolve(__dirname,'..');
const {spawn}=require('node:child_process'),{createInterface}=require('node:readline');
class RiskForecast extends DeadlineForecast{
 // Narrow alternative transport: same single-flight JSONL checks and parent
 // deadline/retirement protocol as DeadlineForecast, only script differs.
 open(){
  this.starts++;
  const o=this.options,child=spawn(o.python,['-u',path.join(root,'tools/bench_risk_worlds.py'),
   '--database',o.database,'--models',o.models,'--input','-','--scenarios-only','--timeout',String(o.adapterTimeout/1000)],
   {cwd:root,env:{...process.env,PYTHONPATH:[path.join(root,'src/python'),root,process.env.PYTHONPATH].filter(Boolean).join(path.delimiter)},
    stdio:['pipe','pipe','inherit'],detached:process.platform!=='win32'});
  this.proc=child;
  const fail=error=>{
   if(this.proc!==child)return;
   this.proc=null;
   if(this.pending){const p=this.pending;this.pending=null;clearTimeout(p.timer);p.reject(error);}
  };
  child.once('error',fail);child.once('exit',(code,signal)=>fail(Error('Alternative adapter exited '+(signal||code))));
  child.stdin.on('error',fail);
  createInterface({input:child.stdout,crlfDelay:Infinity}).on('line',line=>{
   if(this.proc!==child||!this.pending)return;
   const p=this.pending;this.pending=null;clearTimeout(p.timer);
   try{
    const result=JSON.parse(line);
    if(result.id!==p.id)throw Error('Alternative adapter JSONL ID mismatch');
    if((result.status==='scenarios_only'||result.model_id)&&result.model_id!==this.modelId)
     throw Error('Alternative adapter failed exact model ID verification');
    p.resolve(result);
   }catch(e){p.reject(e);this.stop();}
  });
 }
}

// Keep the hidden position outside the forecast boundary: only its spectator
// channel enters public-state reconstruction, never an opposing Side or RNG.
function practiceForecast(forecast,b,i,onProjection) {
 return {
     modelId:forecast.modelId,
     async requestUntil(raw,until){
      const lines=extractChannelMessages(b.log.join('\n'),[0])[0];
      const sample=effective(raw,lines,i);
      const projected={terrain:sample.ledger.field.terrain?.remaining||null,
       eligible_foe_entries:Object.values(sample.ledger.pokemon.opponent).filter(r=>r.active_turns===0&&!r.fainted).length,
       guard_history:Object.values(sample.ledger.pokemon).some(team=>Object.values(team).some(r=>r.protected_turn===b.turn-1)),
       mega_used_by_own:!sample.scenario.allow_mega.own};
      const output=await forecast.requestUntil(sample,until);
      const worlds=output.request?.scenarios||[];
      projected.modeled_worlds=worlds.length;
      projected.foe_choice_scarf_worlds=worlds.filter(v=>v.opponent.some(m=>m.item==='choicescarf')).length;
      projected.foe_fake_out_worlds=worlds.filter(v=>v.opponent.some(m=>m.moves?.includes('fakeout'))).length;
      onProjection(projected);
      return output;
     }
    };
}
async function play({row,seed,seat=1,lead='3614',deadlineMs=5000,budget=8192,forecast,experimentalReplies=false,leanReplies=false,opponentPolicy='independent',record=null}){
 if(!row||!Number.isInteger(seed)||seed<0||seed>65535||![1,2].includes(seat)||
    !/^[1-6]{4}$/.test(lead)||new Set(lead).size!==4||!Number.isSafeInteger(deadlineMs)||deadlineMs<100||deadlineMs>18000)
  throw Error('Invalid synthetic match options');
 if(experimentalReplies&&leanReplies)throw Error('Select just one reply experiment');
 if(!['independent','defensive'].includes(opponentPolicy))throw Error('Unknown opponent policy');
 if(record!==null&&typeof record!=='function')throw Error('Record hook must be callable');
 const ownIndex=seat-1,registered=seat===1?[ours,row.team]:[row.team,ours],ids=registered.map(t=>t.map(v=>sim.toID(v.species)));
 const seats=registered.map((t,i)=>({name:i===ownIndex?'Practice':'Reference',team:structuredClone(t)}));
 const b=new sim.Battle({formatid:owner.format().id,seed:[319,seed,4229,(seed*1237)%65536],send(){},p1:seats[0],p2:seats[1]});
 const workers=[0,1].map(i=>new PhaseWatchdog({profile:i===ownIndex?(leanReplies?'lean':experimentalReplies?'expanded':'stock'):'stock'}));
 const decisions=[],reference_decisions=[],maxRequests=128;
 try{
  const initial_warmup=await Promise.all(workers.map(w=>w.warm()));
  step(b,registered.map((_,i)=>'team '+(i===ownIndex?lead:row.lead)));
  for(let revision=0;!b.ended&&revision<maxRequests;revision++){
   const cmds=[];
   for(const [i,s] of b.sides.entries()){
    if(!s.requestState){cmds.push(null);continue;}
    const w=workers[i];w.invalidate(revision);
    if(s.requestState==='switch'){cmds.push(owner.legal(b,i)[0]);continue;}
    const isOwn=i===ownIndex;
    let projected=null;
    const checked=isOwn?practiceForecast(forecast,b,i,x=>{projected=x;}):null;
    const r=await decideSide({b,s,i,arm:isOwn?'staged':opponentPolicy,registered,ids,forecast:checked,watchdog:w,
       deadlineMs,budget,secondsRemaining:18,decisionId:'sim-'+[seat,seed,revision,i].join('-'),stateRevision:revision});
    cmds.push(r.choice);
    const returnAt=performance.now();
    const adapterRetirement=isOwn?await forecast.drain():null;
    const workerRetirement=await w.drain();
    const sample={turn:b.turn,state:projected,stage:r.incumbent?.stage??null,nodes:r.nodes??0,lower_bound_nodes:!!r.nodes_lower_bound,first_valid_ms:r.first_valid_ms??null,
      total_ms:r.total_ms,clock_expired:r.clock_expired,fallback:!!r.fallback,reply_coverage:r.incumbent?.stats?.reply_classes??null,
      telemetry:telemetry(r,{adapterRetirement,workerRetirement,returnAt,retiredAt:performance.now()})};
    (isOwn?decisions:reference_decisions).push(sample);
    if(record)record({side:isOwn?'practice':'reference',...sample});
   }
   step(b,cmds);
  }
  return {mode:'completed local M-D simulation',seed,seat,opponent:row.id,deadline_ms:deadlineMs,budget,experimental_replies:experimentalReplies,lean_replies:leanReplies,experimental_worlds:forecast instanceof RiskForecast,
   status:b.ended?'complete':'censored',outcome:b.ended?(b.winner?'Practice'===b.winner?'win':'loss':'draw'):null,
   turns:b.turn,decisions,reference_decisions,opponent_policy:opponentPolicy,initial_warmup,replacement_policy:'first legal; not evaluated by this experiment'};
 }finally{b.destroy();await Promise.all(workers.map(w=>w.close()));}
}
module.exports={play,practiceForecast};
