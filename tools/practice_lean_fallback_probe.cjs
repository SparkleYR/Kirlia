'use strict';
// Diagnostic of a separate simulated match; leaves measured campaign files
// and frozen policy sources alone. A different timed trajectory is possible.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const clock=require('./bench_clock_games.cjs'), original=clock.decideSide;
const pins=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
const safe=[];
clock.decideSide=async args=>{
 const r=await original(args);
 if(args.forecast){
  const row=clock.progressRecord(r,'practice');
  safe.push({...row,stage:r.incumbent?.stage??null,
    // Classified by progressRecord's allowlisted strings; no raw exceptions.
    choice_received:typeof r.choice==='string',
    status:['scenarios_only','adapter_error','nonjoint gate'].includes(r.status)?r.status:null});
 }
 return r;
};
const {play}=require('./practice_match.cjs');
async function main(){
 const [models,db,panelPath,panelHash,out]=process.argv.slice(2);
 if(!out)throw Error('Usage: node tools/practice_lean_fallback_probe.cjs MODELS DB PANEL SHA OUTPUT_JSON');
 const bytes=fs.readFileSync(panelPath);if(crypto.createHash('sha256').update(bytes).digest('hex')!==panelHash)throw Error('Wrong frozen panel');
 const row=JSON.parse(bytes).rosters.find(r=>r.id==='arena7');if(!row)throw Error('No registered diagnostic roster');
 const forecast=new clock.DeadlineForecast({python:process.env.PYTHON||'python',models:path.resolve(models),database:path.resolve(db),
  manifestHash:pins.manifest_sha256,adapterTimeout:60000});
 try{
  const probe=await forecast.requestUntil(clock.warmInput(),performance.now()+60000);
  if(probe.model_id!==pins.model_id||probe.status!=='scenarios_only')throw Error('Wrong frozen model');
  const result=await play({row,seed:63301,seat:1,forecast,deadlineMs:5000,budget:8192,leanReplies:true});
  fs.writeFileSync(out,JSON.stringify({mode:'separate timing-dependent diagnostic',panel_sha256:panelHash,status:result.status,outcome:result.outcome,turns:result.turns,decisions:safe},null,2)+'\n',{flag:'wx'});
 }finally{await forecast.shutdown();}
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
