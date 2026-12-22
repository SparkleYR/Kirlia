'use strict';
// Offline game driver. Parent absolute monotonic deadline starts before public
// projection and ends after legal command mapping. Nothing after cutoff wins.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {spawnSync}=require('node:child_process');
const {owner,sim,dex,ours,step,realCommand}=require('./strategy_eval.cjs');
const {loadPanel:oldPanel}=require('./bench_panel.cjs');
const {buildView}=require('./bench_public_view.cjs');
const {ForecastWorker}=require('./bench_live_bundle_games.cjs');
const {pick}=require('./bench_live_controllers.cjs');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {extractChannelMessages}=require('../out/engine/md/upstream/dist/sim/battle.js');
const ROOT=path.resolve(__dirname,'..'),PROTOCOL='offline-clock-v1';
const BASE='452e6148858a842d372a2b5a23662c125fcffe17';
const SIMREV='362d3972f02ecc7a1cf69de7d4415e37754202df';
const ARMS=['combined','staged','actor','search-only','independent'];
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const hashFiles=files=>sha(Buffer.concat(files.map(f=>fs.readFileSync(path.join(ROOT,f)))));
const now=()=>performance.now(),left=at=>Math.max(0,at-now());
const leadValid=x=>typeof x==='string'&&/^[1-6]{4}$/.test(x)&&new Set(x).size===4;

// One module hash for all policies; defensive opponent retains existing public
// view heuristic rather than receiving its opponent's hidden set or RNG.
function runPolicy(request,arm,emit,options={}){
 if(arm==='defensive'){
  const res=pick(request,'defensive',options.maxChoose);
  const update={...res,stage:'defensive'};if(update.actions)emit(update);
  return update;
 }
 return require('./clock_policy.cjs').runPolicy(request,arm,emit,options);
}

class DeadlineForecast extends ForecastWorker {
 constructor(opts){super(opts);this.cleanup=Promise.resolve(0);this.starts=0;}
 open(){this.starts++;super.open();}
 stop(){
  const child=this.proc;this.proc=null;if(!child)return;
  const started=now();
  this.cleanup=new Promise((resolve,reject)=>{
   let timer;
   const finish=()=>{clearTimeout(timer);resolve(now()-started);};
   child.once('exit',finish);
   // Retire all in-flight work before any subsequent decision; this
   // process group includes the Python adapter's simulator child.
   try{
    if(process.platform==='win32'&&child.pid)spawnSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'});
    else if(child.pid)process.kill(-child.pid,'SIGKILL');
   }catch(e){if(e.code!=='ESRCH')console.error('Adapter cleanup:',e.message);}
   if(child.exitCode!==null||child.signalCode!==null)return finish();
   timer=setTimeout(()=>reject(Error('Adapter process-tree retirement could not be verified')),3000);timer.unref?.();
  });
 }
 async drain(){const result=await this.cleanup;this.cleanup=Promise.resolve(0);return result;}
 async requestUntil(sample,deadlineAt){
  if(this.pending)throw Error('Forecast worker is single-flight');
  if(left(deadlineAt)<=0)throw Error('deadline-before-adapter');
  if(!this.proc)this.open();
  const child=this.proc;
  if(left(deadlineAt)<=0){this.stop();throw Error('adapter-clock');}
  return new Promise((resolve,reject)=>{
   const id=sample.id,deadline=Math.min(deadlineAt,now()+this.options.adapterTimeout);
   const fail=error=>{
    const p=this.pending;
    if(!p||p.id!==id||this.proc!==child)return;
    this.pending=null;clearTimeout(p.timer);this.stop();reject(error);
   };
   const alarm=()=>{if(left(deadline)>0){this.pending.timer=setTimeout(alarm,Math.ceil(left(deadline)));return;}fail(Error('adapter-clock'));};
   const timer=setTimeout(alarm,Math.max(1,Math.ceil(left(deadline))));
   this.pending={id,timer,reject,resolve:result=>{
    if(now()>=deadline){this.stop();reject(Error('adapter-clock'));}else resolve(result);
   }};
   try{
    const line=JSON.stringify(sample)+'\n';
    if(now()>=deadline)return fail(Error('adapter-clock'));
    child.stdin.write(line,error=>{if(error)fail(error);});
   }catch(e){fail(e);}
  });
 }
 async shutdown(){
  if(this.pending){clearTimeout(this.pending.timer);this.pending=null;}
  if(this.proc)this.stop();
  return await this.drain();
 }
}

function warmInput(){
 // Use old fixed development fixture, never a selected holdout prefix.
 const row=oldPanel().rosters.find(r=>r.split==='development');
 const registered=structuredClone(ours),enemy=structuredClone(row.team),ids=enemy.map(m=>sim.toID(m.species));
 const b=new sim.Battle({formatid:owner.format().id,seed:[42,17,82,14],send(){},
  p1:{name:'WarmPractice',team:structuredClone(registered)},p2:{name:'WarmProbe',team:structuredClone(enemy)}});
 try{
  step(b,['team 1645','team '+row.lead]);
  return {id:'ignored-development-readiness-probe',...buildView(dex,b.p1,ids,extractChannelMessages(b.log.join('\n'),[0])[0]),
   own_team:registered,opponent_preview:ids,seconds_remaining:18};
 }finally{b.destroy();}
}
function loadFrozenPanel(file,expected){
 const raw=fs.readFileSync(file),hash=sha(raw);
 if(!expected||hash!==expected)throw Error('Frozen panel checksum mismatch');
 const panel=JSON.parse(raw);
 if(!Array.isArray(panel.rosters)||!panel.rosters.length||!Array.isArray(panel.seeds)||!panel.seeds.length)
  throw Error('Invalid frozen panel inventory');
 const ids=new Set();
 for(const row of panel.rosters){
  if(!row.id||ids.has(row.id)||!['development','holdout'].includes(row.split)||!row.archetype)
   throw Error('Invalid/duplicate panel row');
  ids.add(row.id);
  if(!Array.isArray(row.team)||row.team.length!==6||new Set(row.team.map(m=>sim.toID(m.species))).size!==6||
     !leadValid(row.lead)||!leadValid(row.altLead))throw Error('Invalid roster/lead '+row.id);
  if(!owner.team(structuredClone(row.team)).valid)throw Error('Illegal frozen roster '+row.id);
 }
 if(panel.seeds.some(s=>!Number.isInteger(s)||s<0||s>65535)||new Set(panel.seeds).size!==panel.seeds.length)
  throw Error('Invalid panel seeds');
 return {panel,hash};
}
function selectGame(panel,opts){
 const row=panel.rosters.find(r=>r.id===opts.roster&&r.split===opts.split);
 if(!row)throw Error('Requested roster not in selected frozen split');
 const index=panel.seeds.indexOf(opts.seed);if(index<0)throw Error('Seed not in frozen panel');
 return {row,lead:index%2===0?row.lead:row.altLead};
}
function fallbackDecision({started,deadlineAt,legal,reason}){
 if(!legal.length)throw Error('No legal fallback');
 const finished=now();
 return {choice:legal[0],accepted:0,received:0,late:0,rejected:0,
  incumbent:null,reason,fallback:reason,fallback_policy:'first-legal',mapping_ms:0,
  total_ms:finished-started,deadline_at:deadlineAt,finished_at:finished,
  returned_after_deadline:finished>=deadlineAt,deadline_overrun_ms:Math.max(0,finished-deadlineAt),
  first_valid_ms:null,last_valid_ms:null,publication_ms:finished-started,
  clock_expired:finished>=deadlineAt||/clock|deadline/.test(reason)};
}

// Actual experimental practice publication path. Explicit token invalidation
// revokes stale incumbents. Never substitute an old-position fallback.
async function decidePractice(w,args){
 const result=await w.decide(args);
 const choice=w.currentChoice(result);
 return {...result,choice,stale:choice===null||result.stale===true};
}

function nodeAccounting(result,arm){
 const incumbentNodes=result.incumbent?.nodes??null;
 const observed=result.nodes_observed_at_cutoff;
 const dispatched=result.dispatch_ms!=null;
 if(!dispatched&&incumbentNodes===null)return {
  nodes:0,last_incumbent_nodes:null,nodes_observed_at_cutoff:arm==='defensive'?null:observed??null,
  nodes_cost_semantics:'engine_not_invoked',nodes_lower_bound:false};
 // Practice policies count real choose() calls in shared memory even when
 // interrupted midway through an unfinished batch. The old defender has no
 // counter hook; its last emitted incumbent is only a reported lower bound.
 if(arm!=='defensive'&&Number.isInteger(observed)&&observed>=0)return {
  nodes:observed,last_incumbent_nodes:incumbentNodes,nodes_observed_at_cutoff:observed,
  nodes_cost_semantics:'shared_choose_counter_at_parent_cutoff',
  nodes_lower_bound:Boolean(result.node_count_lower_bound??(result.timed_out||result.termination_requested))};
 return {nodes:incumbentNodes,last_incumbent_nodes:incumbentNodes,nodes_observed_at_cutoff:null,
  nodes_cost_semantics:arm==='defensive'?'defender_last_reported_incumbent':'unobserved_counter_last_incumbent',
  nodes_lower_bound:true};
}

async function decideSide({b,s,i,arm,registered,ids,forecast,watchdog,deadlineMs,budget,secondsRemaining,decisionId,stateRevision}){
 const started=now(),deadlineAt=started+deadlineMs;
 const logStart=now(),log=extractChannelMessages(b.log.join('\n'),[0])[0],publicLogMs=now()-logStart;
 const legalStart=now(),legal=owner.legal(b,i),legalMs=now()-legalStart;
 const base={turn:b.turn,decision_id:decisionId,public_log_ms:publicLogMs,legality_ms:legalMs,
  view_ms:null,adapter_ms:null,python_preparation_ms:null,python_construction_ms:null,
  production_worlds:0,requested_engine_worlds:0,depth:null,status:null,verified_model:false,joint:null,
  engine_ms:null,nodes:0,last_incumbent_nodes:null,nodes_observed_at_cutoff:null,
  nodes_cost_semantics:'engine_not_invoked',nodes_lower_bound:false,policy:null,stage:null,stage_timings:{},completed_stage_count:0};
 const fallback=(reason,extra={})=>({...base,...fallbackDecision({started,deadlineAt,legal,reason}),...extra});
 if(now()>=deadlineAt)return fallback('clock:projection');
 const viewStart=now(),view=buildView(dex,s,ids[1-i],log);base.view_ms=now()-viewStart;
 if(now()>=deadlineAt)return fallback('clock:projection');
 let request;
 if(forecast){
  const input={id:decisionId,...view,own_team:registered[i],opponent_preview:ids[1-i],seconds_remaining:secondsRemaining};
  const begin=now();let output;
  try{output=await forecast.requestUntil(input,deadlineAt);}catch(e){
   base.adapter_ms=now()-begin;base.status='adapter_error';
   const reason=String(e.message);
   return fallback(/clock|deadline|timeout/.test(reason)?'clock:adapter':'adapter error',{underlying_error:reason});
  }
  base.adapter_ms=now()-begin;base.status=output.status;base.verified_model=output.model_id===forecast.modelId;
  base.python_preparation_ms=output.elapsed?.preparation_s==null?null:1000*output.elapsed.preparation_s;
  base.python_construction_ms=output.elapsed?.construction_s==null?null:1000*output.elapsed.construction_s;
  request=output.request;base.joint=request?.joint??null;base.production_worlds=request?.scenarios?.length??0;base.depth=request?.depth??null;
  if(now()>=deadlineAt)return fallback('clock:adapter');
  if(output.status!=='scenarios_only'||!base.verified_model||!request?.joint||!base.production_worlds)
   return fallback(!request?.joint&&output.status==='scenarios_only'?'nonjoint gate':'adapter '+output.status);
  base.requested_engine_worlds=['actor','independent'].includes(arm)?1:base.production_worlds;
 }else{
  request={scenario:view.scenario,ledger:view.ledger};base.status='public-view-defender';
 }
 const engineStart=now();
 const result=await decidePractice(watchdog,{request,arm,options:{maxChoose:budget},deadlineAt,decisionStartedAt:started,
  legal:[...legal],fallback:legal[0],map:actions=>realCommand(s,actions),stateRevision});
 const done=now(),inc=result.incumbent;
 if(result.stale||result.choice===null)throw Error('Stale simulated decision; do not issue prior-position fallback');
 if(!legal.includes(result.choice))throw Error('Watchdog escaped parent legality gate');
 const accepted=Boolean(inc),err=accepted?null:(result.fallback_reason||result.reason||'no legal incumbent');
 const stages={},mapped=[];for(const event of result.events||[]){if(event.kind==='candidate'&&event.accepted){stages[event.stage]=event.mapped_ms;mapped.push(event.mapped_ms);}}
 return {...base,...result,fallback:err,fallback_policy:accepted?null:'first-legal',
  underlying_error:result.error||inc?.reason||result.reason||null,total_ms:done-started,engine_ms:done-engineStart,
  ...nodeAccounting(result,arm),policy:inc?.policy??null,stage:inc?.stage??null,stage_timings:stages,
  completed_stage_count:Object.keys(stages).length,first_valid_ms:mapped.length?Math.min(...mapped):null,
  last_valid_ms:mapped.length?Math.max(...mapped):null,publication_ms:done-started,expansions:inc?.stats?.attempted_transitions??null,
  clock_expired:result.timed_out||done>=deadlineAt};
}

function progressRecord(d,side){
 const allowed=['turn','decision_id','stage','nodes','last_incumbent_nodes','nodes_observed_at_cutoff','nodes_cost_semantics','nodes_lower_bound','node_snapshot_at','node_snapshot_lag_ms','expansions','accepted','received','late','rejected',
  'total_ms','publication_ms','first_valid_ms','last_valid_ms','public_log_ms','legality_ms','view_ms','adapter_ms',
  'python_preparation_ms','python_construction_ms','engine_ms','mapping_ms','stage_timings',
  'completed_stage_count','verified_model','joint','production_worlds','requested_engine_worlds','depth',
  'fallback_policy','clock_expired','deadline_overrun_ms','returned_after_deadline','worker_restarts',
  'worker_start_ms','worker_ready_ms','worker_cold'];
 const row={record_kind:'decision',side};
 for(const k of allowed)if(d[k]!==undefined)row[k]=d[k];
 const safe=new Set(['timeout','deadline_already_elapsed','clock:projection','clock:adapter','nonjoint gate',
  'adapter error','adapter invalid_input','adapter unavailable','adapter timeout','no_legal_incumbent','worker_error',
  'worker_start_error','worker_send_error','policy_error','closed','complete','no legal incumbent']);
 row.fallback=d.fallback==null?null:safe.has(d.fallback)?d.fallback:'other_failure';
 row.error=d.error||d.underlying_error&&!safe.has(d.underlying_error)?true:false;
 return row;
}

async function playClock(row,arm,seed,swap,lead,forecast,watchdog,reference,opts){
 const started=now(),registered=[structuredClone(ours),structuredClone(row.team)];
 if(swap)registered.reverse();
 const ownIndex=Number(swap),ids=registered.map(t=>t.map(m=>sim.toID(m.species)));
 const sides=registered.map((team,i)=>({name:i===ownIndex?'Practice':'Reference',team:structuredClone(team)}));
 const orders=['1645',lead];if(swap)orders.reverse();
 const b=new sim.Battle({formatid:owner.format().id,seed:[187,seed%65536,2109,(seed*1451)%65536],send(){},p1:sides[0],p2:sides[1]});
 const decisions=[],referenceDecisions=[],fallbacks={},referenceFallbacks={},replacements=[0,0];
 let censored=false;
 try{
  step(b,orders.map(x=>'team '+x));
  for(let ix=0;!b.ended;ix++){
   if(ix>=128){censored=true;break;}
   const cmds=[];
   for(const [i,s] of b.sides.entries()){
    if(!s.requestState){cmds.push(null);continue;}
    const win=i===ownIndex?watchdog:reference;
    // Every decision and replacement advances token; stale result cannot
    // carry a previous triplet incumbent into a new simulator request.
    win.invalidate(ix);
    if(s.requestState==='switch'){replacements[i]++;cmds.push(owner.legal(b,i)[0]);continue;}
    const practice=i===ownIndex,res=await decideSide({b,s,i,arm:practice?arm:'defensive',registered,ids,
     forecast:practice?forecast:null,watchdog:win,deadlineMs:opts.deadlineMs,budget:opts.budget,
     secondsRemaining:opts.secondsRemaining,decisionId:[row.id,arm,seed,swap?2:1,ix,i].join(':'),stateRevision:ix});
    cmds.push(res.choice);
    // Publish a sanitized progress record immediately, before teardown.
    // The private forecast and recommendation details never enter this log.
    if(opts.logDecision)opts.logDecision(progressRecord(res,practice?'practice':'reference'));
    res.forecast_cleanup_ms=practice?await forecast.drain():0;
    res.policy_cleanup_ms=(await win.drain()).retirement_wait_ms;
    if(res.fallback){const c=practice?fallbacks:referenceFallbacks;c[res.fallback]=(c[res.fallback]||0)+1;}
    (practice?decisions:referenceDecisions).push(res);
   }
   step(b,cmds);
  }
  const count=p=>decisions.filter(p).length;
  return {arm,seed,seat:swap?2:1,swap,roster:row.id,archetype:row.archetype,split:row.split,lead,
   opponent:'defensive',deadline_ms:opts.deadlineMs,budget:opts.budget,seconds_remaining:opts.secondsRemaining,
   winner:b.winner||null,score:censored?null:b.winner==='Practice'?1:b.winner==='Reference'?0:.5,censored,turn:b.turn,
   decisions,referenceDecisions,fallbacks,referenceFallbacks,replacements:{practice:replacements[ownIndex],reference:replacements[1-ownIndex]},
   counts:{decisions:decisions.length,verified:count(d=>d.verified_model),joint:count(d=>d.joint===true),
    nonjoint:count(d=>d.joint===false),adapterError:count(d=>d.status==='adapter_error'),adapterTimeout:count(d=>d.fallback==='clock:adapter'),
    clock:count(d=>d.clock_expired),budget:count(d=>/budget/.test(d.underlying_error||'')),mapped:count(d=>!d.fallback),
    combinedPolicyActive:count(d=>d.policy===true)},wall_ms:now()-started};
 }finally{b.destroy();}
}

function contractPolicy(opt,expected){
 if(!opt('--contract')||!opt('--contract-sha256'))throw Error('Holdout requires frozen contract file and checksum');
 const raw=fs.readFileSync(opt('--contract')),contract=JSON.parse(raw);
 if(sha(raw)!==opt('--contract-sha256'))throw Error('Experiment contract checksum mismatch');
 if(contract.schema!=='kirlia-clock-contract-v1'||contract.phase!=='holdout'||contract.protocol!==PROTOCOL)throw Error('Unexpected contract schema');
 for(const [k,v] of Object.entries(expected))if(contract[k]!==v)throw Error('Contract mismatch: '+k);
 if(!contract.rosters.some(r=>r.id===opt('--roster'))||!contract.arms.includes(opt('--arm'))||
    !contract.seeds.includes(Number(opt('--seed')))||!contract.seats.includes(Number(opt('--seat'))))throw Error('Requested game outside frozen contract');
 return {contract,hash:sha(raw)};
}
async function main(){
 const opt=k=>{const i=process.argv.indexOf(k);return i<0?null:process.argv[i+1];};
 const split=opt('--split'),arm=opt('--arm'),seed=Number(opt('--seed')),seat=Number(opt('--seat'));
 if(!['development','holdout'].includes(split)||!ARMS.includes(arm)||!Number.isInteger(seed)||![1,2].includes(seat)||
    !opt('--models')||!opt('--database')||!opt('--panel'))throw Error('Require --panel --panel-sha256 --models --database --split --roster --arm --seed --seat');
 const {panel,hash}=loadFrozenPanel(opt('--panel'),opt('--panel-sha256'));
 const {row,lead}=selectGame(panel,{roster:opt('--roster'),split,seed});
 const forecast=new DeadlineForecast({python:opt('--python')||process.env.PYTHON||'python',models:path.resolve(opt('--models')),
  database:path.resolve(opt('--database')),adapterTimeout:Number(opt('--adapter-timeout-ms')||60000),manifestHash:opt('--manifest-sha256')});
 const expected={baseline:BASE,simulator_revision:SIMREV,panel_sha256:hash,model_id:forecast.modelId,manifest_sha256:forecast.manifestSha,
  budget:8192,seconds_remaining:18};
 if(split==='development'&&(opt('--contract')||opt('--contract-sha256')))throw Error('Development cannot claim preregistered contract');
 const contract=split==='holdout'?contractPolicy(opt,expected):null;
 if(contract&&contract.contract.rosters.find(r=>r.id===row.id)?.archetype!==row.archetype)throw Error('Frozen roster archetype mismatch');
 const deadlineMs=contract?contract.contract.deadline_ms:Number(opt('--deadline-ms')||5000);
 if(![5000,18000].includes(deadlineMs)||opt('--deadline-ms')&&Number(opt('--deadline-ms'))!==deadlineMs)throw Error('Clock must match declared 5s/18s protocol');
 const watchdog=new ClockWatchdog({policyModule:__filename}),reference=new ClockWatchdog({policyModule:__filename});
 const meta={protocol:PROTOCOL,contract_sha256:contract?.hash??null,baseline:BASE,panel_sha256:hash,model_id:forecast.modelId,
  manifest_sha256:forecast.manifestSha,simulator_revision:SIMREV,engine_hash:hashFiles(['src/python/kirlia/simulator/live-model.cjs','src/python/kirlia/simulator/manual-policy.cjs',
   'src/python/kirlia/simulator/md_actions.cjs','src/python/kirlia/simulator/md_policy.cjs','src/python/kirlia/resources/md-manual-actor.json','src/python/kirlia/resources/md-field.json.gz','src/python/kirlia/resources/md-preview.json']),
  policy_module_sha256:hashFiles(['tools/bench_clock_games.cjs','tools/clock_policy.cjs','tools/clock_watchdog.cjs','tools/clock_worker.cjs']),
  python_forecast_sha256:hashFiles(['tools/bench_frozen_bundle.py','src/python/kirlia/live_planner.py','src/python/kirlia/md_live.py']),
  adapter_timeout_ms:forecast.options.adapterTimeout,warm_mode:'fixed-development-probe-and-warmed-policy-workers',
  deadline_ms:deadlineMs,budget:8192,seconds_remaining:18,opponent:'defensive',split,arm,seed,seat,swap:seat===2,roster:row.id,archetype:row.archetype,lead};
 const warmup={};let result;
 const decisionLog=opt('--decision-log');
 if(decisionLog)fs.writeFileSync(decisionLog,'',{flag:'wx'});
 const logDecision=decisionLog?row=>fs.appendFileSync(decisionLog,JSON.stringify(row)+'\n'):null;
 try{
  const probe=warmInput(),t=now(),r=await forecast.requestUntil(probe,t+forecast.options.adapterTimeout);
  warmup.forecast_ms=now()-t;warmup.forecast_status=r.status;
  if(r.status!=='scenarios_only'||r.model_id!==forecast.modelId)throw Error('Warm exact model did not verify');
  warmup.policy=await watchdog.warm();warmup.reference=await reference.warm();
  warmup.policy_ms=warmup.policy.warm_wait_ms;warmup.reference_ms=warmup.reference.warm_wait_ms;
  result=await playClock(row,arm,seed,seat===2,lead,forecast,watchdog,reference,{deadlineMs,budget:8192,secondsRemaining:18,logDecision});
 }catch(e){result={score:null,censored:true,error:String(e.message),winner:null};}
 finally{
  const t=now();await forecast.shutdown();await watchdog.close();await reference.close();warmup.final_cleanup_ms=now()-t;
 }
 console.log(JSON.stringify({...meta,warmup,...result}));
}
if(require.main===module)main().catch(e=>{console.error(String(e.stack||e));process.exitCode=1;});
module.exports={DeadlineForecast,loadFrozenPanel,selectGame,fallbackDecision,warmInput,decideSide,decidePractice,playClock,runPolicy,contractPolicy,progressRecord,nodeAccounting,ARMS};
