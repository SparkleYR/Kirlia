'use strict';
// Re-run original Arena7 timing-dependent scenario entirely offline, using
// new phase telemetry and the old defensive opponent. No historical row
// replaced; this run may take a different trajectory.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {DeadlineForecast,warmInput}=require('./bench_clock_games.cjs');
const {play}=require('./phase_practice_match.cjs');
const pins=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
async function main(){
 const [models,db,panelPath,hash,out]=process.argv.slice(2);
 if(!out)throw Error('Usage: node tools/phase_practice_reprobe.cjs MODELS DB PANEL SHA OUTPUT_JSON');
 const bytes=fs.readFileSync(panelPath);
 if(crypto.createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Wrong tournament panel');
 const row=JSON.parse(bytes).rosters.find(r=>r.id==='arena7');if(!row)throw Error('Expected original Arena7 composition');
 const f=new DeadlineForecast({python:process.env.PYTHON||'python',models:path.resolve(models),database:path.resolve(db),
    manifestHash:pins.manifest_sha256,adapterTimeout:60000});
 try{
  const probe=await f.requestUntil(warmInput(),performance.now()+60000);
  if(probe.status!=='scenarios_only'||probe.model_id!==pins.model_id)throw Error('Wrong frozen model');
  const result=await play({row,seed:63301,seat:1,forecast:f,deadlineMs:5000,budget:8192,leanReplies:true,opponentPolicy:'defensive'});
  fs.writeFileSync(out,JSON.stringify({mode:'separate phase diagnostic; not scored',panel_sha256:hash,...result},null,2)+'\n',{flag:'wx'});
 }finally{await f.shutdown();}
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
