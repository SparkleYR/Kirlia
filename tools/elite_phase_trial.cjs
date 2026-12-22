'use strict';
// Offline matched complete match experiment. No live-state source or game inputs.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {play}=require('./phase_practice_match.cjs');
const {DeadlineForecast,warmInput}=require('./bench_clock_games.cjs');
const {owner}=require('./strategy_eval.cjs');
const pins=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
const ROOT=path.resolve(__dirname,'..');
const ARMS=['baseline','lean'],SEATS=[1,2];
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function plan(rows,seeds){
 if(!Array.isArray(rows)||!rows.length||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Expected distinct rosters');
 if(!Array.isArray(seeds)||!seeds.length||new Set(seeds).size!==seeds.length||seeds.some(n=>!Number.isSafeInteger(n)||n<0||n>65535))throw Error('Invalid seeds');
 return rows.flatMap((row,r)=>seeds.flatMap((seed,k)=>SEATS.flatMap(seat=>{
  const shift=(r+k+seat)%ARMS.length;
  return ARMS.map((_,i)=>({row,seed,seat,arm:ARMS[(i+shift)%ARMS.length]}));
 })));
}
async function main(){
 const [models,database,panelPath,panelHash,outPath,seedText='64901,64933',clock='5000']=process.argv.slice(2);
 if(!models||!database||!panelPath||!panelHash||!outPath)throw Error('Usage: node tools/practice_lean_trial.cjs MODELS DB PANEL SHA256 OUTPUT_DIR SEEDS DEADLINE_MS');
 const bytes=fs.readFileSync(panelPath),panel=JSON.parse(bytes);
 if(hash(bytes)!==panelHash)throw Error('Panel byte checksum mismatch');
 if(panelHash!==require('../tests/fixtures/competitive/md-elite-panel-v2.json').sha256 || seedText!=='64901,64933'||clock!=='5000')throw Error('Use sealed configuration');
 if(owner.runtime.revision!==pins.simulator)throw Error('Wrong pinned simulator');
 const rows=panel.rosters??panel, seeds=seedText.split(',').map(Number),deadlineMs=Number(clock),budget=8192;
 const schedule=plan(rows,seeds);
 if(!Number.isSafeInteger(deadlineMs)||deadlineMs<100||deadlineMs>18000)throw Error('Invalid deadline');
 for(const row of rows){
  if(!Array.isArray(row.team)||row.team.length!==6||!/^([1-6]){4}$/.test(row.lead)||new Set(row.lead).size!==4)throw Error('Invalid roster/lead '+row.id);
  const issues=owner.sim.TeamValidator.get(owner.format().id).validateTeam(structuredClone(row.team));
  if(issues?.length)throw Error('Illegal roster '+row.id+': '+issues.join('; '));
 }
 fs.mkdirSync(outPath,{recursive:true});
 const policyFiles=['elite_phase_trial.cjs','phase_practice_match.cjs','phase_practice_policy.cjs','phase_practice_watchdog.cjs','phase_practice_telemetry.cjs','practice_reply_search.cjs','practice_lean_reply_search.cjs','clock_policy.cjs','clock_watchdog.cjs','clock_worker.cjs','bench_clock_games.cjs','practice_projection.cjs','bench_frozen_bundle.py'];
 const identity={schema:'elite-phase-v2',panel_sha256:panelHash,seeds,deadline_ms:deadlineMs,budget,
  arms:ARMS,seats:SEATS,rosters:rows.map(r=>r.id),model_id:pins.model_id,simulator:pins.simulator,
  sources:Object.fromEntries(policyFiles.map(f=>[f,hash(fs.readFileSync(path.join(__dirname,f),'utf8').replace(/\r\n/g,'\n'))]))};
 const lock=path.join(outPath,'trial.lock'),contract=path.join(outPath,'contract.json'),serialized=JSON.stringify(identity)+'\n';
 fs.writeFileSync(lock,String(process.pid),{flag:'wx'});
 try{
  if(fs.existsSync(contract)){if(fs.readFileSync(contract,'utf8')!==serialized)throw Error('Existing contract differs');}
  else fs.writeFileSync(contract,serialized,{flag:'wx'});
  for(const {row,seed,seat,arm} of schedule){
   const shard=process.env.ELITE_ROSTER;
   if(shard&&row.id!==shard)continue;
   const offset=(rows.indexOf(row)+seeds.indexOf(seed)+seat)%2;
   const opponentPolicy=offset?'independent':'defensive';
   const lead=['3456','5612'][(seeds.indexOf(seed)+seat)%2];
   const id=JSON.stringify([row.id,seed,seat,arm]),file=path.join(outPath,hash(id)+'.json');
   if(fs.existsSync(file)){
    const existing=JSON.parse(fs.readFileSync(file));if(existing.cell!==id||!['complete','censored'].includes(existing.status))throw Error('Invalid existing result');continue;
   }
   const forecast=new DeadlineForecast({python:process.env.PYTHON||'python',models:path.resolve(models),database:path.resolve(database),
     manifestHash:pins.manifest_sha256,adapterTimeout:60000});
   let result;
   try{
    const probe=await forecast.requestUntil(warmInput(),performance.now()+60000);
    if(probe.model_id!==pins.model_id||probe.status!=='scenarios_only')throw Error('Incorrect warmup model');
    result=await play({row:{...row,lead},opponentPolicy,seed,seat,forecast,deadlineMs,budget,experimentalReplies:arm==='expanded',leanReplies:arm==='lean'});
   }finally{await forecast.shutdown();}
   fs.writeFileSync(file,JSON.stringify({cell:id,arm,foe_order:lead,...result})+'\n',{flag:'wx'});
   console.log(JSON.stringify({roster:row.id,seed,seat,arm,status:result.status,outcome:result.outcome}));
  }
 }finally{fs.unlinkSync(lock);}
}
module.exports={plan};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
