'use strict';
// Fresh-seed, disjoint-from-discovery-rosters product-path coordinate repair trial.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const {performance}=require('node:perf_hooks'),{spawnSync}=require('node:child_process');
const {compact}=require('./recovery_availability_trial.cjs');
const ROOT=path.resolve(__dirname,'..'),META=require('../tests/fixtures/competitive/md-recovery-panel-v1.json'),PIN=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
const SEEDS=[14051,15331],ROLES=['trainer','opponent'],ARMS=['stock-actor','remap-actor','stock-actor-first','remap-actor-first'],CAP=480,DEADLINE=3000,CORES=[4,5,6,7];
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),now=()=>performance.now(),finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const key=x=>[x.roster,x.seed,x.role,x.arm].join(':');
const REG=META.rosters.filter(r=>r.primary!=='top');
function plan(){const a=[];for(const [i,r] of REG.entries())for(const [j,s] of SEEDS.entries())for(const [k,role] of ROLES.entries()){
 const bring=r.orders[(i+j)%2],core=CORES[i%CORES.length];
 for(let q=0;q<ARMS.length;q++){const arm=ARMS[(i+j+k+q)%ARMS.length];a.push({roster:r.id,event:r.event,seed:s,role,arm,bring,core});}
 }if(a.length!==192||new Set(a.map(key)).size!==192||CORES.some(c=>a.filter(x=>x.core===c).length!==48))throw Error('Changed prospective holdout grid');return a;}
function digest(f){const b=fs.readFileSync(path.join(ROOT,f));return sha(/\.(?:cjs|js|py|json|toml|txt)$/.test(f)?b.toString('utf8').replace(/\r\n/g,'\n'):b);}
function hashes(){const files=['tools/recovery_slot_holdout.cjs','tools/recovery_slot_holdout_report.py','tools/recovery_availability_trial.cjs','tests/js/recovery-slot-remap.test.cjs','tests/js/recovery-slot-holdout.test.cjs','package.json','package-lock.json','pyproject.toml','requirements.txt','tests/fixtures/competitive/md-recovery-panel-v1.json','tests/fixtures/competitive/md-recovery-panel-v1.json.gz','tests/fixtures/competitive/md-clock-holdout-v1.json','tests/fixtures/competitive/md-postgame-entry-clock-v1.json','tests/fixtures/engine/sources.json'];
 for(const f of ['offline_arena','recovery_actor','recovery_actor_policy','recovery_decision','recovery_projection','recovery_actions','recovery_menu','recovery_slot_remap','recovery_slot_remap_bot','clock_watchdog','clock_worker','strategy_eval','bench_clock_games','bench_public_view','bench_panel','bench_live_bundle_games','bench_live_controllers','clock_policy','random_v3_policy','practice_lean_reply_search','practice_reply_search'])files.push('tools/'+f+'.cjs');files.push('tools/bench_frozen_bundle.py');
 function walk(dir){for(const e of fs.readdirSync(path.join(ROOT,dir),{withFileTypes:true})){const f=dir+'/'+e.name;if(e.name==='__pycache__'||/\.py[co]$/.test(e.name))continue;if(e.isDirectory())walk(f);else if(e.isFile())files.push(f);}}
 walk('src/python/kirlia');return Object.fromEntries([...new Set(files)].sort().map(f=>[f,digest(f)]));}
function contract(models,db){const panel=fs.readFileSync(path.join(ROOT,'tests/fixtures/competitive/md-recovery-panel-v1.json.gz'));
 if(sha(zlib.gunzipSync(panel))!==META.sha256||sha(fs.readFileSync(path.join(models,'manifest.json')))!==PIN.manifest_sha256)throw Error('Incorrect sealed model/registration');
 return {schema:'recovery-slot-holdout-v1',ids:REG.map(r=>r.id),seeds:SEEDS,roles:ROLES,arms:ARMS,cores:CORES,plan:plan(),panel_sha:META.sha256,panel_gzip_sha:sha(panel),model:PIN.model_id,manifest_sha:PIN.manifest_sha256,simulator:PIN.simulator,database_sha:sha(fs.readFileSync(db)),deadline_ms:DEADLINE,native_ceiling:CAP,
  gate:{mode:'matched per mode; repair witness, strictly fewer generic misses, nonworse observed wins, complete replay and integrity',eligible_repair_required:true,automatic_strategic_promotion:false},source_hashes:hashes()};}
function validateJournal(record,c){const journal=record.offline_policy?.decisions,focus=c.role==='trainer'?0:1,mode=c.arm.endsWith('-first')?'actor-first':'public-actor',candidate=c.arm.startsWith('remap-');
 if(record.offline_policy?.controller!==mode||record.offline_policy.side!==c.role||!Array.isArray(journal))throw Error('Incorrect policy journal');
 const revisions=record.steps.flatMap((step,k)=>step.phase[focus]==='move'?[k]:[]);
 if(journal.length!==revisions.length||journal.some((d,k)=>d.revision!==revisions[k]))throw Error('Incomplete/unordered move journal');
 return journal.map(d=>{
  if(d.decision_budget_ms!==DEADLINE||d.native_ceiling!==CAP||!Number.isSafeInteger(d.native_calls)||d.native_calls<0||d.native_calls>CAP||!finite(d.final_ms)||
    (d.first_valid_ms===null)!==!!d.generic_fallback||(d.first_valid_ms!==null&&(!finite(d.first_valid_ms)||d.first_valid_ms>=DEADLINE||d.first_valid_ms>d.final_ms))||d.changed_from_actor&&!d.completed_batches||d.final_ms>=DEADLINE&&!d.expired||/stale_state/.test(String(d.actor_exit)+String(d.verifier_exit)))throw Error('Clock, budget or publication integrity');
  if(!candidate&&Object.keys(d).some(k=>k.startsWith('slot_')))throw Error('Stock contains remap telemetry');
  if(d.slot_remap_selected&&(!d.slot_remap_eligible||d.generic_fallback||!(d.slot_remap_seed_rows>0||d.slot_remap_verifier_rows>0)))throw Error('Invalid selected remap witness');
  return {...compact(d),command_sha:sha(record.steps[d.revision].commands[focus])};
 });}
async function one(c,models,db,save){const {run,parse}=require('./offline_arena.cjs');if(!plan().some(x=>JSON.stringify(x)===JSON.stringify(c)))throw Error('Unregistered cell');
 const candidate=c.arm.startsWith('remap-'),refine=c.arm.endsWith('-first'),start=require('./recovery_slot_remap_bot.cjs').start;
 const args=['--self-play','--opponent',c.roster,'--opponent-bring',c.bring,'--seed',String(c.seed),'--bot-side',c.role,'--save',save,refine?'--actor-first':'--actor'];if(refine)args.push('--models',models,'--database',db);
 const cpu=process.cpuUsage(),t=now();
 // Stock is the exact shipped default start path (no injection); candidate
 // only differs by the isolated remapping hook, which returns stock-interface.
 const report=await run(parse(args),{print:()=>{},...(candidate?{startModel:start}:{})});
 const game_ms=now()-t,u=process.cpuUsage(cpu),record=JSON.parse(fs.readFileSync(save,'utf8'));
 if(report.status!=='complete'||JSON.stringify(record.report)!==JSON.stringify(report)||record.revision!==PIN.simulator||record.seed!==c.seed||record.opponent!==c.roster||record.steps[0].commands[1]!=='team '+c.bring)throw Error('Unconfirmed arena terminal record');
 const score=report.outcome==='win'?1:report.outcome==='loss'?0:report.outcome==='draw'?.5:null;if(score===null)throw Error('Invalid terminal outcome');
 return {...c,complete:true,trainer_score:score,score:c.role==='trainer'?score:1-score,turns:report.turns,requests:report.requests,replacements:report.replacements,
  preview_commands:record.steps[0].commands,transcript_sha:report.transcript_sha256,game_ms,node_user_ms:u.user/1000,node_system_ms:u.system/1000,setup:compact(record.offline_policy.setup),decisions:validateJournal(record,c)};
}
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
async function main(){const [mode,...a]=process.argv.slice(2);if(mode==='one'){console.log(JSON.stringify(await one(JSON.parse(a[0]),...a.slice(1))));return;}
 if(mode!=='run'||a.length!==4)throw Error('Usage: taskset -c CORE node tools/recovery_slot_holdout.cjs run MODELS DB out/FILE.jsonl CORE');
 const core=Number(a[3]),affinity=/^Cpus_allowed_list:\s*(\S+)$/m.exec(fs.readFileSync('/proc/self/status','utf8'))?.[1];if(!CORES.includes(core)||affinity!==String(core))throw Error('Must run on sealed assigned core');
 const [models,db,file]=a.slice(0,3).map(x=>path.resolve(x));if(!file.startsWith(path.join(ROOT,'out')+path.sep))throw Error('Ignored out/ required');
 const con=contract(models,db),fd=fs.openSync(file,'wx'),write=x=>{fs.writeSync(fd,JSON.stringify(x)+'\n');fs.fsyncSync(fd);},af=fs.openSync(file+'.attempts.jsonl','wx'),mark=x=>{fs.writeSync(af,JSON.stringify(x)+'\n');fs.fsyncSync(af);};
 try{write({...con,shard:core});for(const item of con.plan.filter(x=>x.core===core)){
  for(const [f,h] of Object.entries(con.source_hashes))if(digest(f)!==h)throw Error('Frozen source changed '+f);
  const temp=fs.mkdtempSync(path.join(ROOT,'out','slot-holdout-private-')),save=path.join(temp,'battle.json');let result=null;mark({...item,attempt:1,status:'started'});
  try{const p=child([__filename,'one',JSON.stringify(item),models,db,save],240000);result=JSON.parse(p.stdout.trim());if(!result.complete||key(result)!==key(item))throw Error('Wrong match result');
   const r=child([path.join(__dirname,'offline_arena.cjs'),'--replay',save],120000);if(!r.stdout.includes('Replay verified against the pinned simulator.'))throw Error('Unverified independent replay');
   write({...result,attempt:1,replay_verified:true,process_ms:p.wall_ms,tree_user_ms:p.tree_user_ms,tree_system_ms:p.tree_system_ms,replay_ms:r.wall_ms});mark({...item,attempt:1,status:'complete'});console.log(key(item),result.score,result.turns);
  }catch(e){const incident=e.incident||{error_sha:sha(String(e.message)).slice(0,16)};write({...result,...item,attempt:1,complete:false,replay_verified:false,incident,terminal_observed:!!result?.complete});mark({...item,attempt:1,status:'failed',incident});console.error(key(item),'FAILED');}
  finally{fs.rmSync(temp,{recursive:true,force:true});}
 }}finally{fs.closeSync(fd);fs.closeSync(af);}}
module.exports={plan,key,contract,validateJournal,one,ARMS,ROLES,SEEDS,CAP,DEADLINE,CORES};if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
