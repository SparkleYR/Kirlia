'use strict';
// Sealed, offline strategy factorial. This deliberately does not change
// offline-clock-v1 or any production runtime. It uses a separately frozen
// roster/seed experiment and the ordinary staged practice decision path.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {spawn,spawnSync,execFileSync}=require('node:child_process');
const {createInterface}=require('node:readline');
const {owner,sim,ours,step}=require('./strategy_eval.cjs');
const {DeadlineForecast,loadFrozenPanel,warmInput,decideSide,progressRecord}=require('./bench_clock_games.cjs');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const ROOT=path.resolve(__dirname,'..');
const BASE='e17bb31b6eb5ad8ebacbfa505ff0db45ca72a072';
const PRODUCTION_TREE='d3c936dc2b26f02e46b37680b84f024df61b5f07';
const PROTOCOL='offline-strategy-factorial-v1';
const ROSTERS=['trick-room-clock-3','sun-clock-3','screens-clock-3','setup-clock-3','priority-clock-3','defensive-clock-3'];
const ARMS=['reference','worlds-only','preview-only','both'];
const SEED=52997,SEATS=[1,2],DEADLINE=5000,BUDGET=8192;
const PANEL_SHA='c812a4fbc4789b0fb35172ca0cc453105061fdc5edc68dda89a069ee2e270fb3';
const MANIFEST_SHA='2a655a6b317c52f9178e95535719959a63e8d4c43df0e3eb7ac42742d62eecd5';
const MODEL='e00e55cd0209c76d26ad1ef267d872f018de4468ccc711c42a5fa9a2dcd11fc1';
const SIMREV='362d3972f02ecc7a1cf69de7d4415e37754202df';
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),now=()=>performance.now(),left=at=>Math.max(0,at-now());
const sourceSha=p=>sha(fs.readFileSync(path.join(ROOT,p),'utf8').replace(/\r\n/g,'\n'));
const ENGINE_FILES=['src/python/kirlia/simulator/live-model.cjs','src/python/kirlia/simulator/manual-policy.cjs',
 'src/python/kirlia/simulator/md_actions.cjs','src/python/kirlia/simulator/md_policy.cjs','src/python/kirlia/resources/md-manual-actor.json',
 'src/python/kirlia/resources/md-field.json.gz','src/python/kirlia/resources/md-preview.json'];
const engineHash=()=>sha(Buffer.concat(ENGINE_FILES.map(f=>fs.readFileSync(path.join(ROOT,f)))));
function variant(arm){
 if(!ARMS.includes(arm))throw Error('Unknown factorial arm');
 return {worlds:arm==='worlds-only'||arm==='both'?'risk':'reference',preview:arm==='preview-only'||arm==='both'?'challenger':'baseline'};
}
function previewInput(own,foe,arm,id){
 if(!Array.isArray(own)||own.length!==6||!Array.isArray(foe)||foe.length!==6||
    foe.some(x=>typeof x!=='string'||!/^[a-z0-9]+$/.test(x))||new Set(foe).size!==6)
  throw Error('Preview requires own registered six and exactly six public enemy IDs, not enemy sets');
 if(!['baseline','challenger'].includes(arm))throw Error('Unknown preview arm');
 const encode=m=>({species:sim.toID(m.species),item:sim.toID(m.item||''),ability:sim.toID(m.ability),
  nature:m.nature,evs:{...m.evs},moves:m.moves.map(sim.toID)});
 const sets=own.map(encode);
 if(new Set(sets.map(m=>m.species)).size!==6)throw Error('Invalid own six');
 return {request_id:id,own:sets,foe:[...foe],arm};
}
function normalizePreview(own,command){
 if(!Array.isArray(command)||command.length!==4||new Set(command).size!==4||command.some(x=>typeof x!=='string'))return null;
 const ids=own.map(m=>sim.toID(m.species));
 if(command.some(id=>!ids.includes(id)))return null;
 const order=command.map(id=>ids.indexOf(id)+1).join('');
 return /^[1-6]{4}$/.test(order)&&new Set(order).size===4?{order,selected_four:[...command],selected_lead:command.slice(0,2)}:null;
}
function canonical(x){
 if(Array.isArray(x))return x.map(canonical);
 if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));
 return x;
}
const fingerprint=(x,excluded=[])=>sha(JSON.stringify(canonical(Object.fromEntries(Object.entries(x).filter(([k])=>!excluded.includes(k))))));
function attachFingerprint(output,sample){
 const risk=output?.risk_world_selection;
 return {world_context_sha256:fingerprint(sample,['id']),world_variant_sha256:output?.request?.scenarios?sha(JSON.stringify(canonical(output.request.scenarios))):null,
  risk_world_status:risk?.status??null,risk_world_kind:risk?.kind??null,risk_world_signature_rank:risk?.signature_rank??null,risk_world_slot:risk?.slot??null,
  risk_world_selection_ms:output?.elapsed?.risk_world_selection_s==null?null:1000*output.elapsed.risk_world_selection_s};
}

class TracingForecast extends DeadlineForecast{
 constructor(opts){super(opts);this.lastFingerprint=null;}
 async requestUntil(sample,deadlineAt){
  this.lastFingerprint={world_context_sha256:fingerprint(sample,['id']),world_variant_sha256:null};
  const output=await super.requestUntil(sample,deadlineAt);
  this.lastFingerprint=attachFingerprint(output,sample);
  return output;
 }
}
class RiskForecast extends TracingForecast{
 // Narrow alternative transport: same single-flight JSONL checks and parent
 // deadline/retirement protocol as DeadlineForecast, only script differs.
 open(){
  this.starts++;
  const o=this.options,child=spawn(o.python,['-u',path.join(ROOT,'tools/bench_risk_worlds.py'),
   '--database',o.database,'--models',o.models,'--input','-','--scenarios-only','--timeout',String(o.adapterTimeout/1000)],
   {cwd:ROOT,env:{...process.env,PYTHONPATH:[path.join(ROOT,'src/python'),ROOT,process.env.PYTHONPATH].filter(Boolean).join(path.delimiter)},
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

class PreviewWorker{
 constructor({python,database}){this.python=python;this.database=database;this.proc=null;this.pending=null;this.cleanup=Promise.resolve(0);}
 async warm(){
  if(this.proc)throw Error('Preview worker already open');
  const start=now(),child=spawn(this.python,['-u',path.join(ROOT,'tools/preview_stress_trial.py'),'--serve','--database',this.database],
   {cwd:ROOT,env:{...process.env,PYTHONPATH:[path.join(ROOT,'src/python'),ROOT,process.env.PYTHONPATH].filter(Boolean).join(path.delimiter)},
    stdio:['pipe','pipe','inherit'],detached:process.platform!=='win32'});
  this.proc=child;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{this.pending=null;this.stop();reject(Error('preview readiness timeout'));},120000);
   this.pending={ready:true,timer,resolve:x=>resolve({ready_ms:now()-start,protocol:x.protocol}),reject};
   const fail=e=>{
    if(this.proc!==child)return;
    this.proc=null;
    const p=this.pending;this.pending=null;if(p){clearTimeout(p.timer);p.reject(e);}
   };
   child.once('error',fail);child.once('exit',(code,signal)=>fail(Error('Preview adapter exited '+(signal||code))));child.stdin.on('error',fail);
   createInterface({input:child.stdout,crlfDelay:Infinity}).on('line',line=>{
    if(this.proc!==child||!this.pending)return;
    const p=this.pending;this.pending=null;clearTimeout(p.timer);
    try{
     const output=JSON.parse(line);
     if(p.ready){if(output.ready!==true||output.protocol!=='preview-stress-v1')throw Error('Unexpected preview readiness');}
     else if(output.request_id!==p.id)throw Error('Preview request ID mismatch');
     p.resolve(output);
    }catch(e){p.reject(e);this.stop();}
   });
  });
 }
 stop(){
  const child=this.proc;this.proc=null;if(!child)return;
  const started=now();
  this.cleanup=new Promise((resolve,reject)=>{
   let timer;const finish=()=>{clearTimeout(timer);resolve(now()-started);};
   child.once('exit',finish);
   try{if(process.platform==='win32'&&child.pid)spawnSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'});else if(child.pid)process.kill(-child.pid,'SIGKILL');}
   catch(e){if(e.code!=='ESRCH'){reject(e);return;}}
   if(child.exitCode!==null||child.signalCode!==null)return finish();
   timer=setTimeout(()=>reject(Error('Preview worker retirement could not be verified')),3000);timer.unref?.();
  });
 }
 async requestUntil(input,deadlineAt){
  if(this.pending||!this.proc)throw Error('Preview worker not warm/single-flight');
  if(left(deadlineAt)<=0)throw Error('preview-clock');
  const child=this.proc;
  return new Promise((resolve,reject)=>{
   const fail=e=>{
    const p=this.pending;if(!p||p.id!==input.request_id||this.proc!==child)return;
    this.pending=null;clearTimeout(p.timer);this.stop();reject(e);
   };
   const alarm=()=>{if(left(deadlineAt)>0){this.pending.timer=setTimeout(alarm,Math.ceil(left(deadlineAt)));return;}fail(Error('preview-clock'));};
   const timer=setTimeout(alarm,Math.max(1,Math.ceil(left(deadlineAt))));
   this.pending={id:input.request_id,timer,reject,resolve:output=>{
    if(now()>=deadlineAt){this.stop();reject(Error('preview-clock'));}else resolve(output);
   }};
   try{const body=JSON.stringify(input)+'\n';if(now()>=deadlineAt)return fail(Error('preview-clock'));child.stdin.write(body,e=>{if(e)fail(e);});}
   catch(e){fail(e);}
  });
 }
 async shutdown(){
  if(this.pending){clearTimeout(this.pending.timer);this.pending=null;}
  if(this.proc)this.stop();
  return await this.cleanup;
 }
}

async function choosePreview(worker,own,foe,arm,id,deadlineMs=DEADLINE,budget=BUDGET){
 const started=now(),deadlineAt=started+deadlineMs;
 const fallback=reason=>{
  const done=now(),ids=own.slice(0,4).map(m=>sim.toID(m.species));
  return {order:'1234',selected_four:ids,selected_lead:ids.slice(0,2),status:reason==='preview-clock'?'late':'missing',fallback:reason,
   latency_ms:done-started,deadline_ms:deadlineMs,deadline_overrun_ms:Math.max(0,done-deadlineAt),
   clock_expired:done>=deadlineAt||reason==='preview-clock',nodes:null,phase_ms:null};
 };
 let input,output,context;
 try{
  input=previewInput(own,foe,arm,id);context=fingerprint(input,['request_id','arm']);
  if(now()>=deadlineAt)return {...fallback('preview-clock'),preview_context_sha256:context};
  output=await worker.requestUntil(input,deadlineAt);
 }catch(e){return {...fallback(/clock|deadline|timeout/.test(e.message)?'preview-clock':'preview-error'),preview_context_sha256:context??null};}
 const mappingStart=now();
 const selected=normalizePreview(own,output.command);
 const done=now();
 if(done>=deadlineAt)return {...fallback('preview-clock'),preview_context_sha256:context,nodes:Number.isInteger(output.nodes)?output.nodes:null};
 if(output.error||output.fallback||!selected||!Number.isInteger(output.nodes)||output.nodes<0||output.nodes>budget)
  return {...fallback('preview-invalid'),preview_context_sha256:context,nodes:Number.isInteger(output.nodes)?output.nodes:null};
 return {...selected,status:'complete',fallback:null,latency_ms:done-started,deadline_ms:deadlineMs,
  mapping_ms:done-mappingStart,deadline_overrun_ms:0,clock_expired:false,nodes:output.nodes,
  phase_ms:output.phase_ms??null,rollouts:output.rollouts??(output.nodes===0?0:null),
  candidate_count:output.candidate_count??null,changed:output.changed??null,preview_context_sha256:context};
}

function sanitizedDecision(res,side,extra={}){
 return {...progressRecord(res,side),...extra,policy_cleanup_ms:res.policy_cleanup_ms,forecast_cleanup_ms:res.forecast_cleanup_ms};
}
async function play(row,condition,seed,seat,forecast,previewWorker,watchdog,reference,logDecision){
 const started=now(),swap=seat===2,registered=[structuredClone(ours),structuredClone(row.team)];
 if(swap)registered.reverse();
 const ownIndex=Number(swap),ids=registered.map(t=>t.map(m=>sim.toID(m.species))),v=variant(condition);
 // The only opposing preview input is the public species-six. No lead,
 // actual item, ability, set, SP or simulator side object crosses that gate.
 const preview=await choosePreview(previewWorker,registered[ownIndex],ids[1-ownIndex],v.preview,[row.id,condition,seed,seat,'preview'].join(':'));
 preview.cleanup_ms=await previewWorker.shutdown();
 preview.total_wall_ms=preview.latency_ms+preview.cleanup_ms;preview.context_sha256=preview.preview_context_sha256??null;
 if(logDecision)logDecision({record_kind:'preview',...preview});
 const sides=registered.map((team,i)=>({name:i===ownIndex?'Practice':'Reference',team:structuredClone(team)}));
 const orders=swap?[row.lead,preview.order]:[preview.order,row.lead];
 const b=new sim.Battle({formatid:owner.format().id,seed:[187,seed%65536,2109,(seed*1451)%65536],send(){},p1:sides[0],p2:sides[1]});
 const decisions=[],referenceDecisions=[],fallbacks={},referenceFallbacks={},replacements=[0,0],replacementEvents=[];
 let censored=false;
 try{
  step(b,orders.map(x=>'team '+x));
  for(let ix=0;!b.ended;ix++){
   if(ix>=128){censored=true;break;}
   const cmds=[];
   for(const [i,s] of b.sides.entries()){
    if(!s.requestState){cmds.push(null);continue;}
    const practice=i===ownIndex,win=practice?watchdog:reference;
    win.invalidate(ix);
    if(s.requestState==='switch'){
     const t=now(),legal=owner.legal(b,i);
     if(!legal.length)throw Error('No legal shared replacement command');
     cmds.push(legal[0]);replacements[i]++;
     const event={record_kind:'replacement',side:practice?'practice':'reference',turn:b.turn,total_ms:now()-t,
      fallback:'first-legal-replacement',delivered:true};
     replacementEvents.push(event);if(logDecision)logDecision(event);
     continue;
    }
    if(practice)forecast.lastFingerprint=null;
    const res=await decideSide({b,s,i,arm:practice?'staged':'defensive',registered,ids,forecast:practice?forecast:null,
     watchdog:win,deadlineMs:DEADLINE,budget:BUDGET,secondsRemaining:18,decisionId:[row.id,condition,seed,seat,ix,i].join(':'),stateRevision:ix});
    cmds.push(res.choice);
    const extra=practice?{world_context_sha256:forecast.lastFingerprint?.world_context_sha256??null,
     world_variant_sha256:forecast.lastFingerprint?.world_variant_sha256??null,
     risk_world_status:forecast.lastFingerprint?.risk_world_status??null,risk_world_kind:forecast.lastFingerprint?.risk_world_kind??null,
     risk_world_signature_rank:forecast.lastFingerprint?.risk_world_signature_rank??null,
     risk_world_slot:forecast.lastFingerprint?.risk_world_slot??null,
     risk_world_selection_ms:forecast.lastFingerprint?.risk_world_selection_ms??null}:{};
    if(logDecision)logDecision(sanitizedDecision(res,practice?'practice':'reference',extra));
    res.forecast_cleanup_ms=practice?await forecast.drain():0;
    res.policy_cleanup_ms=(await win.drain()).retirement_wait_ms;
    if(res.fallback){const c=practice?fallbacks:referenceFallbacks;c[res.fallback]=(c[res.fallback]||0)+1;}
    (practice?decisions:referenceDecisions).push(sanitizedDecision(res,practice?'practice':'reference',extra));
   }
   step(b,cmds);
  }
  const count=p=>decisions.filter(p).length;
  return {status:censored?'censored':'complete',score:censored?null:b.winner==='Practice'?1:b.winner==='Reference'?0:.5,
   winner:b.winner||null,censored,turn:b.turn,preview,decisions,referenceDecisions,fallbacks,referenceFallbacks,
   replacements:{practice:replacements[ownIndex],reference:replacements[1-ownIndex]},replacement_events:replacementEvents,
   counts:{decisions:decisions.length,verified:count(d=>d.verified_model),joint:count(d=>d.joint===true),
    mapped:count(d=>!d.fallback),clock:count(d=>d.clock_expired),fallback:count(d=>!!d.fallback)},wall_ms:now()-started};
 }finally{b.destroy();}
}

function checkContract(raw,expectedHash,opts){
 if(sha(raw)!==expectedHash)throw Error('Factorial contract byte hash mismatch');
 const c=JSON.parse(raw);
 if(c.schema!=='kirlia-strategy-factorial-v1'||c.protocol!==PROTOCOL||c.phase!=='holdout'||c.base!==BASE||c.production_tree!==PRODUCTION_TREE||
    c.panel_sha256!==PANEL_SHA||c.manifest_sha256!==MANIFEST_SHA||c.model_id!==MODEL||c.simulator_revision!==SIMREV||c.engine_hash!==engineHash()||
    c.seed!==SEED||JSON.stringify(c.seeds)!==JSON.stringify([SEED])||c.deadline_ms!==DEADLINE||JSON.stringify(c.rosters)!==JSON.stringify(ROSTERS)||JSON.stringify(c.arms)!==JSON.stringify(ARMS)||
    JSON.stringify(c.seats)!==JSON.stringify(SEATS)||c.action_deadline_ms!==DEADLINE||c.preview_deadline_ms!==DEADLINE||
    c.budget!==BUDGET||c.opponent!=='defensive'||!c.sources||Object.keys(c.sources).length<10||
    !c.assets||Object.keys(c.assets).length<12||!c.production_blob_ids||Object.keys(c.production_blob_ids).length<15||
    !ENGINE_FILES.every(file=>c.assets[file]&&c.production_blob_ids[file]))
  throw Error('Unexpected factorial contract');
 if(!ROSTERS.includes(opts.roster)||!ARMS.includes(opts.arm)||opts.seed!==SEED||!SEATS.includes(opts.seat))
  throw Error('Game outside sealed factorial schedule');
 const git=args=>execFileSync('git',args,{cwd:ROOT,encoding:'utf8'}).trim();
 if(git(['rev-parse','HEAD:src/python/kirlia'])!==PRODUCTION_TREE||
    git(['status','--porcelain','--untracked-files=normal','--','src/python/kirlia']))
  throw Error('Pinned production subtree identity or working status differs');
 for(const [file,digest] of Object.entries(c.production_blob_ids||{})){
  if(path.isAbsolute(file)||file.includes('..')||git(['rev-parse','HEAD:'+file])!==digest)
   throw Error('Pinned production data blob differs: '+file);
 }
 for(const [file,digest] of Object.entries(c.assets||{})){
  if(path.isAbsolute(file)||file.includes('..')||sha(fs.readFileSync(path.join(ROOT,file)))!==digest)
   throw Error('Consumed raw asset differs: '+file);
 }
 for(const [file,digest] of Object.entries(c.sources)){
  if(path.isAbsolute(file)||file.includes('..')||sourceSha(file)!==digest)throw Error('Frozen source mismatch: '+file);
 }
 return c;
}
async function main(){
 const opt=k=>{const i=process.argv.indexOf(k);return i===-1?null:process.argv[i+1];};
 const split=opt('--split'),arm=opt('--arm'),seed=Number(opt('--seed')),seat=Number(opt('--seat')),roster=opt('--roster');
 if(!['development','holdout'].includes(split)||!ARMS.includes(arm)||!Number.isInteger(seed)||!SEATS.includes(seat)||!roster||
    !opt('--models')||!opt('--database')||!opt('--panel'))throw Error('Explicit split/arm/seed/seat/roster/models/database/panel required');
 const options={roster,arm,seed,seat};
 const {panel,hash}=loadFrozenPanel(opt('--panel'),PANEL_SHA);
 const row=panel.rosters.find(r=>r.id===roster&&r.split===split);
 if(!row)throw Error('Requested opaque roster absent from split');
 let contract=null,contractHash=null;
 if(split==='holdout'){
  if(!opt('--contract')||!opt('--contract-sha256'))throw Error('Holdout requires newly sealed factorial contract');
  contractHash=opt('--contract-sha256');contract=checkContract(fs.readFileSync(opt('--contract')),contractHash,options);
 }else if(opt('--contract')||opt('--contract-sha256')||ROSTERS.includes(roster))throw Error('Development cannot select sealed holdout or use its contract');
 const python=opt('--python')||process.env.PYTHON||'python',database=path.resolve(opt('--database')),models=path.resolve(opt('--models'));
 if(sha(fs.readFileSync(database))!==(contract?.database_sha256??sha(fs.readFileSync(database))))throw Error('Database changed from contract');
 const F=variant(arm).worlds==='risk'?RiskForecast:TracingForecast;
 const forecast=new F({python,models,database,adapterTimeout:60000,manifestHash:MANIFEST_SHA});
 if(forecast.modelId!==MODEL)throw Error('Incorrect frozen actor model');
 const previewWorker=new PreviewWorker({python,database});
 const watchdog=new ClockWatchdog({policyModule:path.join(ROOT,'tools/bench_clock_games.cjs')});
 const reference=new ClockWatchdog({policyModule:path.join(ROOT,'tools/bench_clock_games.cjs')});
 const warmup={},meta={protocol:PROTOCOL,contract_sha256:contractHash,base:BASE,panel_sha256:hash,
  model_id:forecast.modelId,manifest_sha256:forecast.manifestSha,simulator_revision:SIMREV,engine_hash:engineHash(),split,arm,seed,seat,roster,roster_id:roster,
  roster_signature_sha256:sha(JSON.stringify(row.team)),
  archetype:row.archetype,opponent:'defensive',action_deadline_ms:DEADLINE,preview_deadline_ms:DEADLINE,deadline_ms:DEADLINE,budget:BUDGET,
  variant:variant(arm),source_hashes:contract?.sources??null};
 const decisionLog=opt('--decision-log');if(decisionLog)fs.writeFileSync(decisionLog,'',{flag:'wx'});
 const logDecision=decisionLog?x=>fs.appendFileSync(decisionLog,JSON.stringify(x)+'\n'):null;
 let result;
 try{
  const t=now(),probe=await forecast.requestUntil(warmInput(),t+60000);
  warmup.forecast_ms=now()-t;warmup.forecast_status=probe.status;
  if(probe.status!=='scenarios_only'||probe.model_id!==MODEL)throw Error('Warm forecast failed model verification');
  warmup.preview=await previewWorker.warm();
  warmup.policy=await watchdog.warm();warmup.reference=await reference.warm();
  result=await play(row,arm,seed,seat,forecast,previewWorker,watchdog,reference,logDecision);
 }catch(e){result={status:'error',score:null,censored:true,error:String(e.message),winner:null};}
 finally{
  const t=now();
  await Promise.all([forecast.shutdown(),previewWorker.shutdown(),watchdog.close(),reference.close()]);
  warmup.final_cleanup_ms=now()-t;
 }
 console.log(JSON.stringify({...meta,warmup,...result}));
}
if(require.main===module)main().catch(e=>{console.error(String(e.stack||e));process.exitCode=1;});
module.exports={previewInput,normalizePreview,choosePreview,variant,attachFingerprint,checkContract,ROSTERS,ARMS,SEED,SEATS,PROTOCOL,BASE,DEADLINE,BUDGET};
