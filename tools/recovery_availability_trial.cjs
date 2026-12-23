'use strict';
// Paired actual offline arena run, exact existing and experimental start hooks.
// All rows (including any failures) retained; one cold process per game.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const {performance}=require('node:perf_hooks'),{spawnSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..'),META=require('../tests/fixtures/competitive/md-recovery-panel-v1.json'),PIN=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
const SEEDS=[60317,61031],ROLES=['trainer','opponent'],ARMS=['stock','stable'],CAP=480,DEADLINE=3000;
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),now=()=>performance.now(),finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const key=x=>[x.roster,x.seed,x.role,x.arm].join(':');
const IDS=META.rosters.filter(r=>r.primary==='top').map(r=>r.id);
function plan(){const a=[];for(const [i,id] of IDS.entries())for(const [j,s] of SEEDS.entries())for(const [k,role] of ROLES.entries()){
 const r=META.rosters.find(x=>x.id===id),bring=r.orders[(i+j)%2];
 for(const arm of ((i+j+k)%2?[...ARMS].reverse():ARMS))a.push({roster:id,event:r.event,seed:s,role,arm,bring});
 }if(a.length!==48||new Set(a.map(key)).size!==48)throw Error('Changed prospective 48-cell grid');return a;}
function digest(f){const b=fs.readFileSync(path.join(ROOT,f));return sha(/\.(?:cjs|js|py|json|toml|txt)$/.test(f)?b.toString('utf8').replace(/\r\n/g,'\n'):b);}
function hashes(){const files=['tools/recovery_availability_trial.cjs','tools/recovery_availability_report.py','package.json','package-lock.json','pyproject.toml','requirements.txt','tests/fixtures/competitive/md-recovery-panel-v1.json','tests/fixtures/competitive/md-recovery-panel-v1.json.gz','tests/fixtures/competitive/md-clock-holdout-v1.json','tests/fixtures/competitive/md-postgame-entry-clock-v1.json','tests/fixtures/engine/sources.json'];
 for(const f of ['offline_arena','recovery_actor','recovery_actor_policy','recovery_decision','recovery_projection','recovery_actions','recovery_menu','recovery_availability_slots','recovery_availability_bot','clock_watchdog','clock_worker','strategy_eval','bench_clock_games','bench_public_view','bench_panel','bench_live_bundle_games','bench_live_controllers','clock_policy','random_v3_policy','practice_lean_reply_search','practice_reply_search'])files.push('tools/'+f+'.cjs');files.push('tools/bench_frozen_bundle.py');
 function walk(dir){for(const e of fs.readdirSync(path.join(ROOT,dir),{withFileTypes:true})){const f=dir+'/'+e.name;if(e.name==='__pycache__'||/\.py[co]$/.test(e.name))continue;if(e.isDirectory())walk(f);else if(e.isFile())files.push(f);}}
 walk('src/python/kirlia');return Object.fromEntries([...new Set(files)].sort().map(f=>[f,digest(f)]));}
function contract(models,db){
 const panel=fs.readFileSync(path.join(ROOT,'tests/fixtures/competitive/md-recovery-panel-v1.json.gz'));
 if(sha(zlib.gunzipSync(panel))!==META.sha256||sha(fs.readFileSync(path.join(models,'manifest.json')))!==PIN.manifest_sha256)throw Error('Incorrect sealed model/registration');
 return {schema:'recovery-availability-v1',ids:IDS,seeds:SEEDS,roles:ROLES,arms:ARMS,plan:plan(),panel_sha:META.sha256,panel_gzip_sha:sha(panel),model:PIN.model_id,manifest_sha:PIN.manifest_sha256,simulator:PIN.simulator,database_sha:sha(fs.readFileSync(db)),deadline_ms:DEADLINE,native_ceiling:CAP,
  gate:{service_delta_min:.1,zero_call_miss_ratio_max:.5,nonworse_service:true,nonworse_wins:true,zero_integrity_failures:true,corroboration_required:true},source_hashes:hashes()};
}
function safeLabel(v){return typeof v==='string'&&/^[\w .:-]{1,96}$/.test(v)?v:'other-'+sha(String(v)).slice(0,12);}
function compact(o,deep=false){const out={};for(const [k,v] of Object.entries(o||{})){
 if(!/^[a-zA-Z0-9_]{1,64}$/.test(k))continue;
 if(v===null||typeof v==='boolean'||finite(v))out[k]=v;
 else if(typeof v==='string'&&['reason','stage','fallback_kind','quality_scope','actor_exit','actor_completion','verifier_exit','verifier_completion'].includes(k))out[k]=safeLabel(v);
 else if(!deep&&['phase_ms','actor','verifier','actor_close','verifier_close'].includes(k)&&v&&typeof v==='object')out[k]=compact(v,true);
 }return out;}
function validateJournal(record,c,setup){
 const journal=record.offline_policy?.decisions,focus=c.role==='trainer'?0:1;
 if(record.offline_policy?.controller!=='actor-first'||record.offline_policy.side!==c.role||!Array.isArray(journal))throw Error('Incorrect policy journal');
 const revisions=record.steps.flatMap((step,k)=>step.phase[focus]==='move'?[k]:[]);
 if(journal.length!==revisions.length||journal.some((d,k)=>d.revision!==revisions[k]))throw Error('Incomplete/unordered move journal');
 const out=[];
 for(const d of journal){
  if(d.decision_budget_ms!==DEADLINE||d.native_ceiling!==CAP||!Number.isSafeInteger(d.native_calls)||d.native_calls<0||d.native_calls>CAP||!finite(d.final_ms)||
    (d.first_valid_ms===null)!==!!d.generic_fallback||(d.first_valid_ms!==null&&(!finite(d.first_valid_ms)||d.first_valid_ms>=DEADLINE||d.first_valid_ms>d.final_ms))||d.changed_from_actor&&!d.completed_batches)throw Error('Clock, budget or publication integrity');
  if(c.arm==='stable'&&(d.native_calls!==(d.actor_native_calls??0)+(d.verifier_native_calls??0)||d.actor_preserved_cold&&d.actor_input_posted||d.verifier_preserved_cold&&d.verifier_input_posted))throw Error('Stable route ledger integrity');
  const step=record.steps[d.revision];out.push({...compact(d),command_sha:sha(step.commands[focus])});
 }
 if(c.arm==='stable'&&(!setup.close_verified||!setup.actor_close?.verified||!setup.verifier_close?.verified))throw Error('Stable retirement unverified');
 return out;
}
async function one(c,models,db,save){
 const {run,parse}=require('./offline_arena.cjs');if(!plan().some(x=>JSON.stringify(x)===JSON.stringify(c)))throw Error('Unregistered cell');
 const start=require(c.arm==='stock'?'./recovery_actor.cjs':'./recovery_availability_bot.cjs').start;
 const args=['--self-play','--actor-first','--models',models,'--database',db,'--opponent',c.roster,'--opponent-bring',c.bring,'--seed',String(c.seed),'--bot-side',c.role,'--save',save];
 let controller=null;const cpu=process.cpuUsage(),t=now();
 // Wrapper captures the exact start result, with no controller or choice modification.
 const report=await run(parse(args),{print:()=>{},startModel:async o=>{controller=await start(o);return controller;}});
 const game_ms=now()-t,u=process.cpuUsage(cpu),record=JSON.parse(fs.readFileSync(save,'utf8'));
 if(!controller||report.status!=='complete'||JSON.stringify(record.report)!==JSON.stringify(report)||record.revision!==PIN.simulator||record.seed!==c.seed||record.opponent!==c.roster||record.steps[0].commands[1]!=='team '+c.bring)throw Error('Unconfirmed arena terminal record');
 const score=report.outcome==='win'?1:report.outcome==='loss'?0:report.outcome==='draw'?.5:null;
 if(score===null)throw Error('Invalid terminal outcome');
 return {...c,complete:true,trainer_score:score,score:c.role==='trainer'?score:1-score,turns:report.turns,requests:report.requests,replacements:report.replacements,
  preview_commands:record.steps[0].commands,transcript_sha:report.transcript_sha256,game_ms,node_user_ms:u.user/1000,node_system_ms:u.system/1000,setup:compact(controller.setup),decisions:validateJournal(record,c,controller.setup)};
}
// Local Linux campaign CPU accounting includes reaped worker children. Bound
// child process-group shutdown (including auxiliary workers) on a hung cell.
const WRAP=`import os,signal,subprocess,resource,sys,json
p=subprocess.Popen(sys.argv[2:],start_new_session=True)
try:
 code=p.wait(timeout=float(sys.argv[1]))
except subprocess.TimeoutExpired:
 os.killpg(p.pid,signal.SIGKILL);p.wait();code=124
r=resource.getrusage(resource.RUSAGE_CHILDREN)
print('RECOVERY_CPU '+json.dumps([r.ru_utime*1000,r.ru_stime*1000]),file=sys.stderr,flush=True)
sys.exit(code if code>=0 else 128-code)`;
function child(a,timeout){const t=now(),p=spawnSync(process.env.PYTHON||'python',['-B','-c',WRAP,String(timeout/1000),process.execPath,...a],{cwd:ROOT,encoding:'utf8',timeout:timeout+10000,maxBuffer:4*1024*1024});
 const wall_ms=now()-t,line=(p.stderr||'').split(/\r?\n/).find(x=>x.startsWith('RECOVERY_CPU '));
 if(p.error||p.status!==0||!line){const e=Error('Child failed');e.incident={code:p.status??null,signal:p.signal??null,wall_ms,error_sha:sha(String(p.stderr||p.error?.message||'')).slice(0,16)};throw e;}
 const [tree_user_ms,tree_system_ms]=JSON.parse(line.slice(13));if(!finite(tree_user_ms)||!finite(tree_system_ms))throw Error('Invalid process CPU');return {stdout:p.stdout,wall_ms,tree_user_ms,tree_system_ms};}
async function main(){const [mode,...a]=process.argv.slice(2);
 if(mode==='one'){console.log(JSON.stringify(await one(JSON.parse(a[0]),...a.slice(1))));return;}
 if(mode!=='run'||a.length!==3)throw Error('Usage: taskset -c 4 node tools/recovery_availability_trial.cjs run MODELS DATABASE out/FILE.jsonl');
 const affinity=/^Cpus_allowed_list:\s*(\S+)$/m.exec(fs.readFileSync('/proc/self/status','utf8'))?.[1];if(affinity!=='4')throw Error('Availability campaign must use assigned CPU4');
 const [models,db,file]=a.map(x=>path.resolve(x));if(!file.startsWith(path.join(ROOT,'out')+path.sep))throw Error('Ignored out/ required');
 const c=contract(models,db),fd=fs.openSync(file,'wx'),write=x=>{fs.writeSync(fd,JSON.stringify(x)+'\n');fs.fsyncSync(fd);};
 const attempts=fs.openSync(file+'.attempts.jsonl','wx'),mark=x=>{fs.writeSync(attempts,JSON.stringify(x)+'\n');fs.fsyncSync(attempts);};
 try{write(c);for(const item of c.plan){
  for(const [f,h] of Object.entries(c.source_hashes))if(digest(f)!==h)throw Error('Frozen source changed '+f);
  const temp=fs.mkdtempSync(path.join(ROOT,'out','availability-private-')),save=path.join(temp,'battle.json');let result=null;
  mark({...item,attempt:1,status:'started'});
  try{const p=child([__filename,'one',JSON.stringify(item),models,db,save],240000);result=JSON.parse(p.stdout.trim());if(!result.complete||key(result)!==key(item))throw Error('Wrong match result');
   const r=child([path.join(__dirname,'offline_arena.cjs'),'--replay',save],120000);
   if(!r.stdout.includes('Replay verified against the pinned simulator.'))throw Error('Unverified independent replay');
   write({...result,attempt:1,replay_verified:true,process_ms:p.wall_ms,tree_user_ms:p.tree_user_ms,tree_system_ms:p.tree_system_ms,replay_ms:r.wall_ms});mark({...item,attempt:1,status:'complete'});console.log(key(item),result.score,result.turns);
  }catch(e){const incident=e.incident||{error_sha:sha(String(e.message)).slice(0,16)};write({...result,...item,attempt:1,complete:false,replay_verified:false,incident,terminal_observed:!!result?.complete});mark({...item,attempt:1,status:'failed',incident});console.error(key(item),'FAILED');}
  finally{fs.rmSync(temp,{recursive:true,force:true});}
 }}finally{fs.closeSync(fd);fs.closeSync(attempts);}}
module.exports={plan,key,contract,compact,validateJournal,one,ARMS,ROLES,SEEDS,CAP,DEADLINE};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
