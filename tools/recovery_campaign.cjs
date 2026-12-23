'use strict';
// Fixed independent offline battle experiment. No real game input, raw private models or trace in evidence.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib'),{performance}=require('node:perf_hooks');
const {owner,sim,ours,step}=require('./strategy_eval.cjs');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {DeadlineForecast,warmInput}=require('./bench_clock_games.cjs');
const {publicLines,board,ruleCmd}=require('./offline_arena.cjs');
const {buildSample,menuPub,correctForecast}=require('./recovery_projection.cjs');
const {menuMap,key}=require('./recovery_actions.cjs');
const {arenaLegal}=require('./recovery_menu.cjs');
const pin=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json'),meta=require('../tests/fixtures/competitive/md-recovery-panel-v1.json');
const ROOT=path.resolve(__dirname,'..'),base='tests/fixtures/competitive/md-recovery-panel-v1';
const arms=['forecast-actor','lean-search','lean-actor','independent','public-actor','public-actor-first'],seeds=[27449,28901],refs=['defensive','independent'],clocks=[3000,18000],cap=480;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=x=>sha(JSON.stringify(x)),now=()=>performance.now();
const label=x=>x==null?null:typeof x==='string'&&/^[a-zA-Z0-9_:-]{1,64}$/.test(x)?x:'other-'+sha(String(x)).slice(0,12);
const rows=()=>{const raw=zlib.gunzipSync(fs.readFileSync(path.join(ROOT,base+'.json.gz')),{maxOutputLength:256*1024});if(sha(raw)!==meta.sha256)throw Error('Panel integrity');return JSON.parse(raw).rosters;};
function plan(){
 const cells=[];
 for(const deadline of clocks)for(const [r,roster] of meta.rosters.entries())for(const [j,seed] of seeds.entries())for(const seat of [1,2]){
  const alt=(r+j+seat)%2,ref=refs[(r+j+seat)%2];
  for(const reference of deadline===3000?refs:[ref])for(const [k] of arms.entries()){
   const arm=arms[(r+j+seat+refs.indexOf(reference)+k)%arms.length];
   cells.push({roster:roster.id,deadline,seed,seat,reference,arm,lead:roster.orders[alt],own_order:['3614','1645'][alt]});
  }
 }
 return cells;
}
const cellKey=c=>[c.roster,c.deadline,c.seed,c.seat,c.reference,c.arm].join(':');
function sources(){
 const files=['package.json','package-lock.json','pyproject.toml','requirements.txt',base+'.json',base+'.json.gz','tests/fixtures/competitive/md-postgame-entry-clock-v1.json','tests/fixtures/engine/sources.json','tests/js/recovery-campaign.test.cjs','tests/python/test_recovery_campaign_report.py','tools/recovery_campaign_report.py'];
 // These are the transitive source closure of the worker, parent and forecast,
 // not ongoing independent research files.
 for(const name of ['recovery_campaign.cjs','recovery_campaign_policy.cjs','recovery_campaign_panel.cjs','recovery_actor_policy.cjs','recovery_decision.cjs','recovery_actor.cjs','recovery_projection.cjs','recovery_actions.cjs','recovery_menu.cjs','strategy_eval.cjs','offline_arena.cjs','clock_watchdog.cjs','clock_worker.cjs','bench_clock_games.cjs','bench_panel.cjs','bench_frozen_bundle.py','bench_public_view.cjs','bench_live_bundle_games.cjs','bench_live_controllers.cjs','random_v3_policy.cjs','clock_policy.cjs','practice_lean_reply_search.cjs','practice_reply_search.cjs','tournament_panel.cjs'])files.push('tools/'+name);
 function walk(dir){for(const x of fs.readdirSync(path.join(ROOT,dir),{withFileTypes:true})){const f=dir+'/'+x.name;if(x.name==='__pycache__'||/\.py[co]$/.test(x.name))continue;if(x.isDirectory())walk(f);else if(x.isFile())files.push(f);}}
 walk('src/python/kirlia');
 return Object.fromEntries([...new Set(files)].sort().map(f=>[f,digest(f)]));
}
function digest(f){const b=fs.readFileSync(path.join(ROOT,f));return sha(/\.(?:js|cjs|py|json|txt|toml)$/.test(f)?b.toString('utf8').replace(/\r\n/g,'\n'):b);}
function contract(models,db){
 if(rows().length!==18||plan().length!==1296)throw Error('Invalid fixed grid');
 if(sha(fs.readFileSync(path.join(models,'manifest.json')))!==pin.manifest_sha256)throw Error('Wrong model manifest');
 return {schema:'kirlia-recovery-clock-v1',panel_sha256:meta.sha256,seeds,clocks,arms,refs,cap,cells:1296,simulator:pin.simulator,model:pin.model_id,model_manifest_sha256:pin.manifest_sha256,database_sha256:sha(fs.readFileSync(db)),source_hashes:sources()};
}
function mapLegacy(s,commands,raw){
 if(!Array.isArray(raw)||!raw.length)return null;
 const a=raw.map(x=>{
  const slot=Number.isInteger(x.slot)?x.slot:s.active.findIndex(m=>m&&!m.fainted&&m.species.id===x.actor);
  return {...x,slot,kind:x.kind==='switch'?'switch':'move',target_side:x.target?x.target_side||'foe':null};
 }).sort((a,b)=>a.slot-b.slot);
 if(a.some(x=>x.slot<0)||new Set(a.map(x=>x.slot)).size!==a.length)return null;
 return commands.get(key(a))||null;
}
function newRecord(started,deadline){
 return {first_valid_ms:null,final_ms:null,native_calls:0,count_lower_bound:false,generic_fallback:true,fallback_kind:'first-legal',expired:false,changed_from_actor:false,stage:null,completed_batches:0,worlds:0,phase_ms:{},deadline_ms:deadline,reason:null};
}
async function comparator({b,i,ownTeam,revision,watchdog:w,forecast,deadlineMs,turnStart,legal,arm}){
 const at=turnStart+deadlineMs,rec=newRecord(turnStart,deadlineMs);let backup=null,choice=null,initial=null;
 w.invalidate(revision);const current=()=>{if(!w.isCurrent(revision))throw Error('Stale controller revision');};
 const finish=reason=>{current();rec.final_ms=now()-turnStart;rec.expired||=now()>=at;rec.generic_fallback=choice==null;rec.fallback_kind=choice?null:backup?'public-rule':'first-legal';rec.reason=label(reason);rec.changed_from_actor=!!initial&&initial!==choice;return {choice:choice||backup||legal[0],record:rec};};
 if(now()>=at)return finish('legal-enumeration-deadline');
 const lines=publicLines(b);let t=now(),pub=board(lines);
 const foeId='p'+(2-i),side=b.sides[i],safeBattle={dex:b.dex,field:{terrain:b.field.terrain},sides:i?[{id:foeId},side]:[side,{id:foeId}]};
 const c=ruleCmd(safeBattle,i,legal,pub);if(now()<at&&legal.includes(c))backup=c;rec.phase_ms.backup=now()-t;
 if(now()>=at)return finish('backup-deadline');
 t=now();const prepared=buildSample({b,i,ownTeam,revision,lines});rec.phase_ms.projection=now()-t;
 if(!prepared.sample||now()>=at)return finish('public-projection-unavailable');
 const sample=prepared.sample,commands=menuMap(b.sides[i],legal,menuPub(b.sides[i],prepared.pub));let req={joint:true,scenarios:[sample.scenario],ledger:sample.ledger};
 if(forecast){t=now();let z;try{z=await forecast.requestUntil(sample,at);}catch(e){rec.phase_ms.forecast=now()-t;return finish('forecast-unavailable');}
  rec.phase_ms.forecast=now()-t;if(z.model_id!==forecast.modelId||z.status!=='scenarios_only'||!z.request?.joint||!z.request.scenarios?.length)return finish('forecast-unverified');
  const fixed=correctForecast(z.request,sample);if(!fixed)return finish('forecast-public-incompatible');req=fixed.request??fixed;
 }
 rec.worlds=req.scenarios?.length||0;if(!rec.worlds||now()>=at)return finish('world-deadline');
 const workerArm=arm==='forecast-actor'?'actor':arm==='ref-independent'?'independent':arm==='ref-defensive'?'reference-defensive':arm;
 t=now();const result=await w.decide({request:req,arm:workerArm,stateRevision:revision,deadlineAt:at,decisionStartedAt:turnStart,legal,fallback:backup||legal[0],
  map:x=>mapLegacy(b.sides[i],commands,x),onIncumbent:e=>{current();if(e.state_revision!==revision||!legal.includes(e.choice)||e.incumbent.accepted_at>=at)return;
   choice=e.choice;rec.stage=e.incumbent.stage;if(initial===null){initial=e.choice;rec.first_valid_ms=e.incumbent.accepted_at-turnStart;}else rec.completed_batches++;},
  options:{maxChoose:cap}});
 current();if(result.stale)throw Error('Stale controller result');rec.phase_ms.worker=now()-t;rec.native_calls=result.nodes_observed_at_cutoff??0;rec.count_lower_bound=!!result.node_count_lower_bound;
 rec.expired=!!result.timed_out;rec.dispatched=result.dispatch_ms!==null;rec.dispatch_ms=result.dispatch_ms;rec.worker_cold=result.worker_cold;rec.worker_ready_ms=result.worker_ready_ms;rec.worker_restarts=result.worker_restarts;
 return finish(result.reason);
}
function compact(r){
 const x={};for(const [k,v] of Object.entries(r)){
  if(!/^[a-zA-Z0-9_]{1,64}$/.test(k))continue;
  if(v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))x[k]=v;
  else if(['stage','reason','fallback_kind','forecast_failure'].includes(k))x[k]=label(v);
  else if(k==='phase_ms'&&v&&typeof v==='object')x[k]=Object.fromEntries(Object.entries(v).filter(([k,v])=>/^[a-zA-Z0-9_]{1,64}$/.test(k)&&typeof v==='number'&&Number.isFinite(v)&&v>=0));
  else if(k==='quality_scope'&&Array.isArray(v))x[k]=v.map(label);
 }return x;
}
function battle(reg,ownIndex,seed){
 const teams=reg.map((t,i)=>({name:i===ownIndex?'Practice':'Reference',team:structuredClone(t)}));
 return new sim.Battle({formatid:owner.format().id,seed:[219,seed,4253,(seed*1561)%65536],send(){},p1:teams[0],p2:teams[1]});
}
function replay(reg,ownIndex,c,steps,terminal){
 const b=battle(reg,ownIndex,c.seed);
 try{for(const cmds of steps){for(const [i,s] of b.sides.entries())if(s.requestState&&!arenaLegal(owner,b,i).includes(cmds[i]))throw Error('Replay command illegal');step(b,cmds);}
 if(!b.ended||b.winner!==terminal.winner||b.turn!==terminal.turns||hash(publicLines(b))!==terminal.transcript_sha256)throw Error('Native transcript differs');
 }finally{b.destroy();}
}
async function game(row,c,models,db){
 const ownIndex=c.seat-1,reg=ownIndex?[row.team,ours]:[ours,row.team],b=battle(reg,ownIndex,c.seed),ws=[0,1].map(i=>new ClockWatchdog({policyModule:require.resolve(i===ownIndex&&c.arm.startsWith('public-')?'./recovery_actor_policy.cjs':'./recovery_campaign_policy.cjs')}));
 const forecast=c.arm==='public-actor'?null:new DeadlineForecast({python:process.env.PYTHON||'python',models,database:db,manifestHash:pin.manifest_sha256,adapterTimeout:60000});
 const start=now(),cpu=process.cpuUsage(),setup={},decisions=[],reference=[],steps=[],replacements=[0,0];let phase='warmup';
 try{
  let t=now();if(forecast){const q=await forecast.requestUntil(warmInput(),now()+60000);if(q.model_id!==pin.model_id||q.status!=='scenarios_only')throw Error('Forecast warmup mismatch');}setup.forecast_ms=now()-t;
  for(const [i,w] of ws.entries()){t=now();await w.warm();setup['worker_'+i+'_ms']=now()-t;}setup.total_ms=now()-start;
  const preview=reg.map((_,i)=>'team '+(i===ownIndex?c.own_order:c.lead));step(b,preview);steps.push(preview);phase='match';
  for(let rev=1;rev<512&&!b.ended;rev++){
   const cmds=[];
   for(const [i,s] of b.sides.entries()){
    if(!s.requestState){cmds.push(null);continue;}
    const begin=now(),legal=arenaLegal(owner,b,i);if(!legal.length)throw Error('No legal native menu');
    if(s.requestState==='switch'){const c=ruleCmd(b,i,legal,board(publicLines(b)));cmds.push(legal.includes(c)?c:legal[0]);replacements[i]++;continue;}
    const own=i===ownIndex;
    const args={b,i,ownTeam:reg[i],revision:rev,watchdog:ws[i],forecast:own?forecast:null,deadlineMs:c.deadline,budget:cap,turnStart:begin,legal};
    const x=own&&c.arm.startsWith('public-')?await require('./recovery_decision.cjs').decide({...args,refine:c.arm==='public-actor-first'}):await comparator({...args,arm:own?c.arm:'ref-'+c.reference});
    const returned=now()-begin,r=compact(x.record);
    if(!legal.includes(x.choice)||!Number.isInteger(r.native_calls)||r.native_calls<0||r.native_calls>cap||r.first_valid_ms!=null&&(r.first_valid_ms<0||r.first_valid_ms>=c.deadline)||!Number.isFinite(r.final_ms))throw Error('Native choice or clock invalid');
    const context=hash({rev,lines:publicLines(b),own_request:s.activeRequest,legal:[...legal].sort()});
    (own?decisions:reference).push({revision:rev,turn:b.turn,...r,context_sha256:context,choice_sha256:sha(x.choice),controller_return_ms:returned});
    cmds.push(x.choice);
    // Retirement is separately timed and completed before next seat. No
    // overlapping native work/timers on this shared core.
    t=now();await ws[i].drain();if(own&&forecast)await forecast.drain();const target=own?decisions:reference;target.at(-1).retirement_ms=now()-t;
   }
   step(b,cmds);steps.push(cmds);
  }
  if(!b.ended)throw Error('Request limit; incomplete game');
  const terminal={winner:b.winner||'',turns:b.turn,transcript_sha256:hash(publicLines(b))};
  phase='native-replay';const t2=now();replay(reg,ownIndex,c,steps,terminal);const used=process.cpuUsage(cpu);
  return {...c,complete:true,score:b.winner==='Practice'?1:b.winner==='Reference'?0:.5,turns:b.turn,requests:steps.length,replacements,transcript_sha256:terminal.transcript_sha256,replay_verified:true,setup,wall_ms:now()-start,replay_ms:now()-t2,node_cpu_ms:(used.user+used.system)/1000,decisions,reference_decisions:reference};
 }catch(e){e.attempt={phase,elapsed_ms:now()-start,error_hash:sha(String(e.message)).slice(0,16)};throw e;}
 finally{b.destroy();await Promise.all([...ws.map(w=>w.close()),forecast?.shutdown()]);}
}
async function main(){
 const [model,db,output,shardText]=process.argv.slice(2),shard=Number(shardText);
 if(!output||![0,1,2,3].includes(shard))throw Error('Usage: taskset -c CORE node tools/recovery_campaign.cjs MODELS DB out/DIR SHARD(0..3)');
 const cpu=/^Cpus_allowed_list:\s*(\S+)$/m.exec(fs.readFileSync('/proc/self/status','utf8'))?.[1];if(cpu!==String(shard))throw Error('Shard must be pinned to matching CPU0-3');
 const out=path.resolve(output),models=path.resolve(model),database=path.resolve(db);if(!out.startsWith(path.join(ROOT,'out')+path.sep))throw Error('Output must be ignored out/');
 const con=contract(models,database),bytes=JSON.stringify(con)+'\n';fs.mkdirSync(out,{recursive:true});
 const contractFile=path.join(out,'contract.json');try{fs.writeFileSync(contractFile,bytes,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}
 if(fs.readFileSync(contractFile,'utf8')!==bytes)throw Error('Campaign contract changed');
 const file=path.join(out,'attempts-'+shard+'.jsonl'),history=fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[],append=x=>fs.appendFileSync(file,JSON.stringify(x)+'\n');
 const eligible=rows(),schedule=plan().filter(c=>eligible.findIndex(r=>r.id===c.roster)%4===shard);
 let last=null;
 for(const c of schedule){
  const dir=path.join(out,c.roster);fs.mkdirSync(dir,{recursive:true});const dest=path.join(dir,[c.deadline,c.seed,c.seat,c.reference,c.arm].join('_')+'.json');
  if(fs.existsSync(dest)){const old=JSON.parse(fs.readFileSync(dest,'utf8'));if(!old.complete||!old.replay_verified||cellKey(old)!==cellKey(c)||old.lead!==c.lead||old.own_order!==c.own_order)throw Error('Wrong resume row');continue;}
  const check=last!==c.roster?Object.entries(con.source_hashes):Object.entries(con.source_hashes).filter(([name])=>name.startsWith('tools/'));for(const [name,d] of check)if(digest(name)!==d)throw Error('Frozen source changed '+name);last=c.roster;
  const attempt=1+history.filter(x=>x.status==='started'&&cellKey(x)===cellKey(c)).length;append({...c,attempt,status:'started'});history.push({...c,attempt,status:'started'});
  try{const g=await game(eligible.find(r=>r.id===c.roster),c,models,database);fs.writeFileSync(dest,JSON.stringify(g)+'\n',{flag:'wx'});append({...c,attempt,status:'complete'});console.log(cellKey(c),g.score,g.turns,g.decisions.length);}
  catch(e){append({...c,attempt,status:'failed',...(e.attempt||{error_hash:sha(String(e.message)).slice(0,16)})});throw e;}
 }
}
module.exports={plan,cellKey,contract,mapLegacy,compact,game,arms,seeds,refs,clocks,cap,comparator};
if(require.main===module)main().catch(e=>{console.error(e.stack||e.message);process.exitCode=1;});
