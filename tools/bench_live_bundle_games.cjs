'use strict';
// OPTIONAL offline whole-game benchmark using an existing exact frozen M-D
// execution bundle. No training, device, official competition or network.
// The private Python adapter is persistent and returns the production
// live-planner's request, not hidden opposing sets or battle RNG state.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const {performance}=require('node:perf_hooks');
const {owner,sim,dex,ours,step,realCommand,withoutActor,analyzeLive}=require('./strategy_eval.cjs');
const {loadPanel,FIXTURE}=require('./bench_panel.cjs');
const {pick,BUDGET,ARMS}=require('./bench_live_controllers.cjs');
const {buildView}=require('./bench_public_view.cjs');
const {extractChannelMessages}=require('../out/engine/md/upstream/dist/sim/battle.js');
const root=path.resolve(__dirname,'..');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const engineFiles=['src/python/kirlia/simulator/live-model.cjs','src/python/kirlia/simulator/manual-policy.cjs',
 'src/python/kirlia/simulator/md_actions.cjs','src/python/kirlia/simulator/md_policy.cjs',
 'src/python/kirlia/resources/md-manual-actor.json','src/python/kirlia/resources/md-field.json.gz',
 'src/python/kirlia/resources/md-preview.json'];
const engineHash=sha(Buffer.concat(engineFiles.map(f=>fs.readFileSync(path.join(root,f)))));
const FROZEN_ENGINE='dcb724553d09b803416bdb8903a49225fc56e4efa35f36464e614ba4ffbed4d2';

class ForecastWorker {
 constructor({python,models,database,adapterTimeout=60000,manifestHash}) {
  this.options={python,models,database,adapterTimeout};
  const raw=fs.readFileSync(path.join(models,'manifest.json'));
  this.manifestSha=sha(raw);
  if(manifestHash&&manifestHash!==this.manifestSha)throw Error('Supplied bundle manifest differs from frozen benchmark hash');
  this.modelId=JSON.parse(raw).model_id;
  if(!this.modelId)throw Error('Exact model manifest has no model ID');
  this.proc=null;this.pending=null;
 }
 open(){
  const o=this.options;
  const child=spawn(o.python,['-u',path.join(root,'tools/bench_frozen_bundle.py'),
   '--database',o.database,'--models',o.models,'--input','-','--scenarios-only',
   '--timeout',String(o.adapterTimeout/1000)],{
   cwd:root,env:{...process.env,PYTHONPATH:[path.join(root,'src/python'),root,process.env.PYTHONPATH].filter(Boolean).join(path.delimiter)},
   stdio:['pipe','pipe','inherit'],detached:process.platform!=='win32'});
  this.proc=child;
  const fail=error=>{
   if(this.proc!==child)return;
   this.proc=null;
   if(this.pending){const p=this.pending;this.pending=null;clearTimeout(p.timer);p.reject(error);}
  };
  child.once('error',fail);
  child.once('exit',(code,signal)=>fail(Error('Private adapter exited '+(signal||code))));
  child.stdin.on('error',fail);
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
  lines.on('line',line=>{
   if(this.proc!==child||!this.pending)return;
   const p=this.pending;this.pending=null;clearTimeout(p.timer);
   try{
    const result=JSON.parse(line);
    if(result.id!==p.id)throw Error('Private adapter JSONL ID mismatch');
    if((result.status==='scenarios_only'||result.model_id)&&result.model_id!==this.modelId)
     throw Error('Private adapter failed exact model ID verification');
    p.resolve(result);
   }catch(e){p.reject(e);this.stop();}
  });
 }
 stop(){
  const child=this.proc;this.proc=null;
  if(!child)return;
  // Timeout/corrupt stream: prevent a late result from crossing into the
  // next sample, and terminate the adapter's own simulator child as well.
  try{if(process.platform!=='win32'&&child.pid)process.kill(-child.pid,'SIGTERM');else child.kill();}catch(e){if(e.code!=='ESRCH')throw e;}
 }
 async request(sample){
  if(this.pending)throw Error('Forecast worker is single-flight');
  if(!this.proc)this.open();
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{
    this.pending=null;this.stop();reject(Error('adapter timeout'));
   },this.options.adapterTimeout);
   this.pending={id:sample.id,resolve,reject,timer};
   this.proc.stdin.write(JSON.stringify(sample)+'\n',err=>{
    if(err&&this.pending?.id===sample.id){
     this.pending=null;clearTimeout(timer);this.stop();reject(err);
    }
   });
  });
 }
 close(){
  if(this.pending)throw Error('Cannot gracefully close a busy adapter');
  if(this.proc){this.proc.stdin.end();this.proc=null;}
 }
}

function pickFromForecast(request,arm,budget=BUDGET){
 if(!request?.joint)return {error:'nonjoint gate',nodes:0,ms:0};
 if(!Array.isArray(request.scenarios)||!request.scenarios.length)return {error:'no production world',nodes:0,ms:0};
 // Both ablation arms retain the exact production depth, all forecast
 // worlds and ledger. Actor and independent controllers use the first of
 // those SAME worlds, in the documented pre-existing single-world format.
 if(arm==='actor'||arm==='independent')return pick({scenario:request.scenarios[0],ledger:request.ledger},arm,budget);
 if(!['combined','search-only'].includes(arm))throw Error('Unknown controller '+arm);
 const start=performance.now(),proto=sim.Battle.prototype,original=proto.choose;
 const limit=Error('equal simulated decision ceiling');let nodes=0;
 proto.choose=function(...args){if(nodes>=budget)throw limit;nodes++;return original.apply(this,args);};
 try{
  const result=(arm==='combined'?analyzeLive:withoutActor)(owner,request);
  const row=result.recommendations[0];
  if(!row)return {error:'no joint recommendation',nodes,ms:performance.now()-start,policy:result.policy?.active??false};
  return {actions:row.actions,nodes,ms:performance.now()-start,policy:result.policy?.active??false};
 }catch(e){return {error:e===limit?'budget':String(e.message),nodes,ms:performance.now()-start};}
 finally{proto.choose=original;}
}

async function game(row,arm,seed,swap,lead,worker,opts){
 const sides=[{name:'Practice',team:structuredClone(ours)},{name:'Reference',team:structuredClone(row.team)}];
 const orders=['1645',lead];if(swap){sides.reverse();orders.reverse();}
 const ownIndex=Number(swap),registered=sides.map(s=>structuredClone(s.team)),ids=registered.map(s=>s.map(m=>sim.toID(m.species)));
 const b=new sim.Battle({formatid:owner.format().id,seed:[187,seed%65536,2109,(seed*1451)%65536],send(){},p1:sides[0],p2:sides[1]});
 const decisions=[],fallbacks={},referenceFallbacks={},replacements=[0,0];let censored=false;
 try{
  step(b,orders.map(x=>'team '+x));
  for(let ix=0;!b.ended;ix++){
   if(ix>=128){censored=true;break;}
   // Spectator channel prefix at the current decision, never an omniscient
   // log. No access to opponent team sets beyond published species IDs.
   const logStart=performance.now(),log=extractChannelMessages(b.log.join('\n'),[0])[0],logMs=performance.now()-logStart;
   const cmds=[];
   for(const [i,s] of b.sides.entries()){
    if(!s.requestState){cmds.push(null);continue;}
    const mark=performance.now(),legal=owner.legal(b,i),legalMs=performance.now()-mark;
    if(s.requestState==='switch'){
     replacements[i]++;cmds.push(legal[0]);continue;
    }
    const viewStart=performance.now(),view=buildView(dex,s,ids[1-i],log),viewMs=performance.now()-viewStart;
    if(i!==ownIndex){
     const res=pick(view,'defensive',opts.budget);
     let cmd=res.actions&&realCommand(s,res.actions);
     if(!legal.includes(cmd)){res.error??='mapped command not legal';cmd=legal[0];}
     if(opts.deadlineMs&&logMs+performance.now()-mark>opts.deadlineMs){res.error='clock';cmd=legal[0];}
     if(res.error)referenceFallbacks[res.error]=(referenceFallbacks[res.error]||0)+1;
     cmds.push(cmd);continue;
    }
    const input={id:[row.id,arm,seed,Number(swap),ix].join(':'),...view,
     own_team:registered[i],opponent_preview:ids[1-i],seconds_remaining:opts.secondsRemaining};
    if(opts.recordInput)opts.recordInput(input);
    const forecastStart=performance.now();
    let output,res;
    try{
     output=await worker.request(input);
     if(output.status!=='scenarios_only'||!output.request)
      res={error:'adapter '+output.status,nodes:0,ms:0};
     else if(!output.request.joint)res={error:'nonjoint gate',nodes:0,ms:0};
    }catch(e){res={error:e.message,nodes:0,ms:0};}
    const adapterMs=performance.now()-forecastStart;
    if(!res)res=pickFromForecast(output.request,arm,opts.budget);
    let cmd=res.actions&&realCommand(s,res.actions);
    if(!legal.includes(cmd)){res.error??='mapped command not legal';cmd=legal[0];}
    const totalMs=logMs+performance.now()-mark;
    const originalError=res.error;
    if(opts.deadlineMs&&totalMs>opts.deadlineMs){res.error='clock';cmd=legal[0];}
    if(res.error)fallbacks[res.error]=(fallbacks[res.error]||0)+1;
    decisions.push({turn:b.turn,decision_id:input.id,public_log_ms:logMs,legality_ms:legalMs,view_ms:viewMs,adapter_ms:adapterMs,
     python_preparation_ms:output?.elapsed?.preparation_s==null?null:1000*output.elapsed.preparation_s,
     python_construction_ms:output?.elapsed?.construction_s==null?null:1000*output.elapsed.construction_s,
     engine_ms:res.ms,total_ms:totalMs,nodes:Math.min(opts.budget,res.nodes||0),policy:res.policy??null,
     status:output?.status??'adapter_error',verified_model:output?.model_id===worker.modelId,joint:output?.request?.joint??null,
     production_worlds:output?.request?.scenarios?.length??0,
     requested_engine_worlds:output?.request?.joint&&res.nodes>0?(['actor','independent'].includes(arm)?1:output.request.scenarios.length):0,
     depth:output?.request?.depth??null,choice:cmd,fallback:res.error||null,underlying_error:originalError||null});
    if(opts.recordDecision)opts.recordDecision(decisions.at(-1));
    cmds.push(cmd);
   }
   step(b,cmds);
  }
  const count=p=>decisions.filter(p).length;
  const joint=count(d=>d.joint===true);
  const verified=count(d=>d.verified_model);
  if(!verified)censored=true;
  return {arm,seed,swap,roster:row.id,archetype:row.archetype,split:row.split,lead,opponent:'defensive',
   budget:opts.budget,deadline_ms:opts.deadlineMs,seconds_remaining:opts.secondsRemaining,
   winner:b.winner||null,score:censored?null:b.winner==='Practice'?1:b.winner==='Reference'?0:.5,censored,turn:b.turn,
   decisions,fallbacks,referenceFallbacks,replacements:{practice:replacements[ownIndex],reference:replacements[1-ownIndex]},
   counts:{decisions:decisions.length,verified,joint,nonjoint:count(d=>d.joint===false),
    adapterError:count(d=>d.status!=='scenarios_only'),adapterTimeout:count(d=>d.underlying_error==='adapter timeout'),
    clock:count(d=>d.fallback==='clock'),budget:count(d=>d.underlying_error==='budget'),
    mapped:count(d=>!d.fallback),combinedPolicyActive:count(d=>d.policy===true)}};
 }finally{b.destroy();}
}

async function main(){
 const opt=n=>{const i=process.argv.indexOf(n);return i===-1?null:process.argv[i+1];};
 const models=opt('--models'),database=opt('--database');
 if(!models||!database)throw Error('Explicit --models and --database required; use existing frozen bundle only');
 if(engineHash!==FROZEN_ENGINE&&!process.argv.includes('--allow-revised'))throw Error('Engine differs from frozen baseline; --allow-revised starts a separate experiment');
 const split=opt('--split')||'development',arms=(opt('--arms')||ARMS.join(',')).split(',');
 if(arms.some(a=>!ARMS.includes(a)))throw Error('Unknown arm');
 const positive=(x,label,defaultValue)=>{const n=x===null?defaultValue:Number(x);if(!Number.isFinite(n)||n<=0)throw Error('Invalid '+label);return n;};
 const budget=positive(opt('--budget'),'budget',BUDGET),secondsRemaining=positive(opt('--seconds'),'seconds remaining',18);
 if(!Number.isInteger(budget)||!Number.isInteger(secondsRemaining))throw Error('Budget and seconds must be integers');
 const deadlineMs=opt('--deadline-ms')===null?null:positive(opt('--deadline-ms'),'deadline',null);
 const adapterTimeout=positive(opt('--adapter-timeout-ms'),'adapter timeout',60000);
 const panel=loadPanel(),rows=panel.rosters.filter(r=>r.split===split&&(!opt('--ids')||opt('--ids').split(',').includes(r.id)));
 const nSeeds=positive(opt('--seeds'),'seed count',1),seeds=panel.seeds.slice(0,nSeeds);
 if(!rows.length||!seeds.length||!Number.isInteger(nSeeds))throw Error('No matching frozen panel games');
 const seatOpt=opt('--seat');
 if(seatOpt!==null&&!['1','2'].includes(seatOpt))throw Error('--seat is 1 or 2; omit for both paired seats');
 const swaps=seatOpt?[seatOpt==='2']:[false,true];
 const worker=new ForecastWorker({python:opt('--python')||process.env.PYTHON||'python',
  models:path.resolve(models),database:path.resolve(database),adapterTimeout,manifestHash:opt('--manifest-sha256')});
 let recordInput=null,recordDecision=null;
 const dump=opt('--public-decisions');
 if(dump){fs.writeFileSync(dump,'',{flag:'wx'});recordInput=x=>fs.appendFileSync(dump,JSON.stringify(x)+'\n');}
 const decisionLog=opt('--decision-log');
 if(decisionLog){fs.writeFileSync(decisionLog,'',{flag:'wx'});recordDecision=x=>fs.appendFileSync(decisionLog,JSON.stringify(x)+'\n');}
 const meta={baseline:panel.metadata.baseline,panel_sha256:sha(fs.readFileSync(FIXTURE)),model_id:worker.modelId,
  manifest_sha256:worker.manifestSha,engine_hash:engineHash,live_model_sha256:sha(fs.readFileSync(path.join(root,'src/python/kirlia/simulator/live-model.cjs'))),
  python_forecast_sha256:sha(Buffer.concat(['tools/bench_frozen_bundle.py','src/python/kirlia/live_planner.py','src/python/kirlia/md_live.py'].map(f=>fs.readFileSync(path.join(root,f))))),
  forecast:'Exact production Python forecast; search-only/combined all worlds; actor/independent first world; common nonjoint/failure/replacement fallback',
  note:'Synthetic public-log cutoff. Equal simulated choose ceiling, not equal CPU; reference shares existing public-view defensive policy.'};
 try{
  for(const row of rows)for(const [index,seed] of seeds.entries())for(const swap of swaps)for(const arm of arms){
   const lead=index>=2?'3412':index===1?row.altLead:row.lead;
   try{console.log(JSON.stringify({...meta,...await game(row,arm,seed,swap,lead,worker,{budget,deadlineMs,secondsRemaining,recordInput,recordDecision})}));}
   catch(e){console.log(JSON.stringify({...meta,roster:row.id,split:row.split,arm,seed,swap,error:String(e.message)}));}
  }
 }finally{worker.close();}
}
if(require.main===module)main().catch(e=>{console.error(String(e.stack||e));process.exitCode=1;});
module.exports={ForecastWorker,pickFromForecast,game};
