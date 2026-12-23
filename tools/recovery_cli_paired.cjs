'use strict';
// Actual shipped standalone arena path. No injected controller, hypothetical
// substitute game, network hookup, or private transcript in the portable rows.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const {performance}=require('node:perf_hooks'),{spawnSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..'),BASE='tests/fixtures/competitive/md-recovery-panel-v1';
const META=require('../tests/fixtures/competitive/md-recovery-panel-v1.json'),PIN=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
const ARMS=['public-rule','public-actor','actor-first'],ROLES=['trainer','opponent'],SEEDS=[57501,57529],CAP=480,DEADLINE=3000;
const IDS=META.rosters.filter(r=>r.primary!=='top').map(r=>r.id);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),now=()=>performance.now();
const key=c=>[c.roster,c.seed,c.role,c.arm].join(':');
const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const label=x=>x==null?null:typeof x==='string'&&/^[\w .:-]{1,96}$/.test(x)?x:'other-'+sha(String(x)).slice(0,12);
function plan(){
 const cells=[];
 for(const [i,id] of IDS.entries())for(const [j,seed] of SEEDS.entries())for(const [k,role] of ROLES.entries()){
  const r=META.rosters.find(x=>x.id===id),order=r.orders[(i+j)%2];
  for(let q=0;q<ARMS.length;q++)cells.push({roster:id,event:r.event,seed,role,arm:ARMS[(i+j+k+q)%ARMS.length],bring:order});
 }
 if(IDS.length!==12||cells.length!==144||new Set(cells.map(key)).size!==144)throw Error('Changed 144-cell grid');
 return cells;
}
function args(c,models,db,file){
 const a=['--self-play','--opponent',c.roster,'--opponent-bring',c.bring,'--seed',String(c.seed),'--save',file];
 if(c.arm==='public-actor')a.push('--actor','--bot-side',c.role);
 if(c.arm==='actor-first')a.push('--actor-first','--bot-side',c.role,'--models',models,'--database',db);
 return a;
}
function digest(file){const b=fs.readFileSync(path.join(ROOT,file));return sha(/\.(?:js|cjs|py|json|txt|toml)$/.test(file)?b.toString('utf8').replace(/\r\n/g,'\n'):b);}
function sourceHashes(){
 const files=['package.json','package-lock.json','pyproject.toml','requirements.txt',BASE+'.json',BASE+'.json.gz','tests/fixtures/competitive/md-postgame-entry-clock-v1.json','tests/fixtures/competitive/md-clock-holdout-v1.json','tests/fixtures/engine/sources.json',
  'tests/js/recovery-cli-paired.test.cjs','tools/recovery_cli_paired_report.py','tools/recovery_cli_paired.cjs'];
 for(const name of ['offline_arena.cjs','recovery_actor.cjs','recovery_actor_policy.cjs','recovery_decision.cjs','recovery_projection.cjs','recovery_actions.cjs','recovery_menu.cjs','strategy_eval.cjs','clock_watchdog.cjs','clock_worker.cjs','bench_clock_games.cjs','bench_panel.cjs','bench_frozen_bundle.py','bench_public_view.cjs','bench_live_bundle_games.cjs','bench_live_controllers.cjs','random_v3_policy.cjs','clock_policy.cjs','practice_lean_reply_search.cjs','practice_reply_search.cjs'])files.push('tools/'+name);
 function walk(dir){for(const e of fs.readdirSync(path.join(ROOT,dir),{withFileTypes:true})){const f=dir+'/'+e.name;if(e.name==='__pycache__'||/\.py[co]$/.test(e.name))continue;if(e.isDirectory())walk(f);else if(e.isFile())files.push(f);}}
 walk('src/python/kirlia');return Object.fromEntries([...new Set(files)].sort().map(f=>[f,digest(f)]));
}
function contract(models,db){
 const raw=zlib.gunzipSync(fs.readFileSync(path.join(ROOT,BASE+'.json.gz')),{maxOutputLength:256*1024});
 if(sha(raw)!==META.sha256||JSON.parse(raw).rosters.length!==18||sha(fs.readFileSync(path.join(models,'manifest.json')))!==PIN.manifest_sha256)throw Error('Wrong sealed panel or model manifest');
 return {schema:'kirlia-recovery-cli-paired-v1',panel_sha256:META.sha256,ids:IDS,seeds:SEEDS,roles:ROLES,arms:ARMS,cells:144,deadline_ms:DEADLINE,native_ceiling:CAP,simulator:PIN.simulator,model:PIN.model_id,model_manifest_sha256:PIN.manifest_sha256,database_sha256:sha(fs.readFileSync(db)),source_hashes:sourceHashes()};
}
function compactJournal(d){
 const labels=new Set(['stage','reason','fallback_kind','quality_scope','actor_exit','actor_completion','verifier_exit','verifier_completion']);
 const out={};for(const [k,v] of Object.entries(d)){
  if(!/^[a-zA-Z0-9_]{1,64}$/.test(k))continue;
  if(v===null||typeof v==='boolean'||finite(v))out[k]=v;
  else if(labels.has(k))out[k]=label(v);
  else if(k==='phase_ms'&&v&&typeof v==='object')out[k]=Object.fromEntries(Object.entries(v).filter(([f,z])=>/^[a-zA-Z0-9_]{1,64}$/.test(f)&&finite(z)));
 }return out;
}
function compactSetup(setup){
 if(!setup||typeof setup!=='object')return {};
 return Object.fromEntries(Object.entries(setup).flatMap(([k,v])=>{
  if(!/^[a-zA-Z0-9_]{1,64}$/.test(k))return [];
  if(finite(v)||typeof v==='boolean'||v===null)return [[k,v]];
  if(k==='actor'&&v&&typeof v==='object')return [[k,Object.fromEntries(Object.entries(v).filter(([f,z])=>/^[a-zA-Z0-9_]{1,64}$/.test(f)&&(finite(z)||typeof z==='boolean'||z===null)))]];
  return [];
 }));
}
function decisionRows(record,c){
 const focus=c.role==='trainer'?0:1,actor=c.arm!=='public-rule',policy=record.offline_policy;
 if(actor&&(!policy||policy.side!==c.role||policy.controller!==(c.arm==='actor-first'?'actor-first':'public-actor')||!Array.isArray(policy.decisions)))throw Error('Missing shipped actor journal');
 if(!actor&&policy)throw Error('Unexpected actor in rule arm');
 const journal=new Map((policy?.decisions||[]).map(d=>[d.revision,d]));
 if(journal.size!==(policy?.decisions||[]).length)throw Error('Duplicate actor revision');
 const rows=[[],[]],used=new Set();let validated=0;
 for(const [revision,r] of record.steps.entries())for(let i=0;i<2;i++){
  const phase=r.phase[i];if(!phase)continue;
  validated++;if(typeof r.commands[i]!=='string')throw Error('Missing recorded native command');
  if(phase!=='move')continue;
  if(actor&&i===focus){
   const d=journal.get(revision);if(!d||!Number.isSafeInteger(d.turn)||d.turn<1)throw Error('Actor journal/request mismatch');used.add(revision);
   if(d.decision_budget_ms!==DEADLINE||d.native_ceiling!==CAP||!Number.isSafeInteger(d.native_calls)||d.native_calls<0||d.native_calls>CAP||!finite(d.final_ms)||
      (d.first_valid_ms===null)!==!!d.generic_fallback||(d.first_valid_ms!==null&&(!finite(d.first_valid_ms)||d.first_valid_ms>=DEADLINE||d.first_valid_ms>d.final_ms)))throw Error('Actor clock/cap evidence invalid');
   rows[i].push({...compactJournal(d),controller:c.arm,arena_return_ms:null,choice_sha256:sha(r.commands[i])});
  }else{
   // Frozen shipped arena has no rule per-decision timer or post-validation
   // callback. Do not turn missing timings into zeros or infer from logs.
   rows[i].push({revision,turn:null,controller:'public-rule',generic_fallback:false,fallback_kind:null,native_calls:0,first_valid_ms:null,final_ms:null,arena_return_ms:null,
    expired:null,stage:'public-rule',choice_sha256:sha(r.commands[i])});
  }
 }
 if(used.size!==journal.size)throw Error('Incomplete per-request evidence');
 return {decisions:rows[focus],reference_decisions:rows[1-focus],setup:compactSetup(policy?.setup),validated_requests:validated};
}
async function one(c,models,db,file){
 const {run,parse}=require('./offline_arena.cjs');if(!plan().some(x=>JSON.stringify(x)===JSON.stringify(c)))throw Error('Unregistered arena cell');
 const cpu=process.cpuUsage(),start=now();
 // Exact shipped start path: no startModel injection, no alternate battle loop.
 const report=await run(parse(args(c,models,db,file)),{print:()=>{}});
 const game_ms=now()-start,usage=process.cpuUsage(cpu),record=JSON.parse(fs.readFileSync(file,'utf8'));
 if(report.status!=='complete'||JSON.stringify(report)!==JSON.stringify(record.report)||record.seed!==c.seed||record.opponent!==c.roster||record.revision!==PIN.simulator||record.steps[0].commands[1]!=='team '+c.bring)throw Error('Nonterminal or mismatched shipped record');
 const score=report.outcome==='win'?1:report.outcome==='loss'?0:report.outcome==='draw'?.5:null;
 if(score===null)throw Error('Missing terminal outcome');
 return {...c,complete:true,trainer_score:score,score:c.role==='trainer'?score:1-score,turns:report.turns,requests:report.requests,replacements:report.replacements,
  opening:report.opening,preview_commands:record.steps[0].commands,transcript_sha256:report.transcript_sha256,game_ms,node_cpu_user_ms:usage.user/1000,node_cpu_system_ms:usage.system/1000,
  ...decisionRows(record,c)};
}
// Linux process-tree CPU includes reaped children, unlike Node's process CPU
// (which includes threads but not forecast Python processes). Explicit wrapper
// marker is parsed only from this controlled local process, not a game log.
const CPU_WRAPPER="import subprocess,resource,sys,json,os,signal\np=subprocess.Popen(sys.argv[2:],start_new_session=True)\ntry:\n p.wait(timeout=float(sys.argv[1]))\nexcept subprocess.TimeoutExpired:\n os.killpg(p.pid,signal.SIGKILL);p.wait();sys.exit(124)\nr=resource.getrusage(resource.RUSAGE_CHILDREN)\nprint('KIRLIA_CPU '+json.dumps([r.ru_utime*1000,r.ru_stime*1000]),file=sys.stderr,flush=True)\nsys.exit(p.returncode if p.returncode>=0 else 128-p.returncode)";
function child(args,timeout){
 const t=now(),r=spawnSync(process.env.PYTHON||'python',['-B','-c',CPU_WRAPPER,String(timeout/1000),process.execPath,...args],{cwd:ROOT,encoding:'utf8',timeout:timeout+20000,maxBuffer:4*1024*1024});
 const process_ms=now()-t,line=(r.stderr||'').split(/\r?\n/).find(x=>x.startsWith('KIRLIA_CPU '));
 if(r.error||r.status!==0||!line){const e=Error('Unconfirmed shipped process '+(r.error?.code||r.status||r.signal||'missing-cpu'));e.incident={status_code:r.status??null,signal:r.signal??null,error_hash:sha(String(r.stderr||r.error?.message||'')).slice(0,16),elapsed_ms:process_ms};throw e;}
 const [tree_user_ms,tree_system_ms]=JSON.parse(line.slice(11));if(!finite(tree_user_ms)||!finite(tree_system_ms))throw Error('Invalid process-tree CPU');
 return {stdout:r.stdout,process_ms,tree_user_ms,tree_system_ms};
}
async function main(){
 const [mode,...tokens]=process.argv.slice(2);
 if(mode==='--one'){const [cell,models,db,file]=tokens;console.log(JSON.stringify(await one(JSON.parse(cell),models,db,file)));return;}
 if(mode!=='--run'||tokens.length!==3)throw Error('Usage: taskset -c 5 node tools/recovery_cli_paired.cjs --run MODELS DB out/DIR');
 const cpu=/^Cpus_allowed_list:\s*(\S+)$/m.exec(fs.readFileSync('/proc/self/status','utf8'))?.[1];if(cpu!=='5')throw Error('Campaign requires assigned CPU5');
 const [models,db,out]=tokens.map(x=>path.resolve(x));if(!out.startsWith(path.join(ROOT,'out')+path.sep))throw Error('Output must be ignored out/');
 const con=contract(models,db),contractBytes=JSON.stringify(con)+'\n';fs.mkdirSync(out,{recursive:true});
 const cf=path.join(out,'contract.json');try{fs.writeFileSync(cf,contractBytes,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}
 if(fs.readFileSync(cf,'utf8')!==contractBytes)throw Error('Frozen CLI contract changed');
 const af=path.join(out,'attempts.jsonl'),history=fs.existsSync(af)?fs.readFileSync(af,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[],append=x=>fs.appendFileSync(af,JSON.stringify(x)+'\n');
 let last=null;
 for(const c of plan()){
  const dir=path.join(out,c.roster);fs.mkdirSync(dir,{recursive:true});const dest=path.join(dir,[c.seed,c.role,c.arm].join('_')+'.json');
  if(fs.existsSync(dest)){const old=JSON.parse(fs.readFileSync(dest));if(!old.complete||!old.replay_verified||key(old)!==key(c)||old.bring!==c.bring)throw Error('Invalid resume row');continue;}
  const check=last!==c.roster?Object.entries(con.source_hashes):Object.entries(con.source_hashes).filter(([name])=>name.startsWith('tools/'));
  for(const [f,h] of check)if(digest(f)!==h)throw Error('Frozen source changed '+f);last=c.roster;
  const attempt=1+history.filter(x=>x.status==='started'&&key(x)===key(c)).length;append({...c,attempt,status:'started'});history.push({...c,attempt,status:'started'});
  const tmp=fs.mkdtempSync(path.join(out,'private-')),save=path.join(tmp,'match.json');
  try{
   const a=child([__filename,'--one',JSON.stringify(c),models,db,save],240000),g=JSON.parse(a.stdout.trim());
   if(!g.complete||key(g)!==key(c))throw Error('Bad shipped worker evidence');
   // Independent fresh Node/arena replay, using the original complete local
   // save. The arena validates every seat's native command and report digest.
   const replay=child([path.join(__dirname,'offline_arena.cjs'),'--replay',save],120000);
   if(!replay.stdout.includes('Replay verified against the pinned simulator.'))throw Error('Replay verification missing');
   const row={...g,replay_verified:true,process_ms:a.process_ms,tree_user_ms:a.tree_user_ms,tree_system_ms:a.tree_system_ms,replay_process_ms:replay.process_ms,replay_tree_user_ms:replay.tree_user_ms,replay_tree_system_ms:replay.tree_system_ms};
   fs.writeFileSync(dest,JSON.stringify(row)+'\n',{flag:'wx'});append({...c,attempt,status:'complete'});fs.rmSync(tmp,{recursive:true,force:true});console.log(key(c),row.score,row.turns,row.decisions.length);
  }catch(e){append({...c,attempt,status:'failed',...(e.incident||{error_hash:sha(String(e.message)).slice(0,16)})});throw e;}
 }
}
module.exports={plan,args,key,contract,decisionRows,compactJournal,compactSetup,ARMS,ROLES,SEEDS,CAP,DEADLINE};
if(require.main===module)main().catch(e=>{console.error(e.stack||e.message);process.exitCode=1;});
