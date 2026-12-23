'use strict';
const fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {decide}=require('./recovery_decision.cjs');
const pin=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
async function start(o){
 const refine=!!o['actor-first'],i=o['bot-side']==='trainer'?0:1;
 const w=new ClockWatchdog({policyModule:require.resolve('./recovery_actor_policy.cjs')});
 let forecast=null;const close=async()=>{const results=await Promise.allSettled([w.close(),forecast?.shutdown()]);const err=results.find(z=>z.status==='rejected');if(err)throw err.reason;};
 const t=performance.now(),setup={};try{
  setup.actor=await w.warm();
  if(refine){
   if(!fs.existsSync(path.join(o.models,'manifest.json'))||!fs.existsSync(o.database))throw Error('Matching verified M-D model manifest and catalogue required');
   const {DeadlineForecast,warmInput}=require('./bench_clock_games.cjs');
   forecast=new DeadlineForecast({python:process.env.PYTHON||'python',models:path.resolve(o.models),database:path.resolve(o.database),manifestHash:pin.manifest_sha256,adapterTimeout:60000});
   const s=performance.now(),r=await forecast.requestUntil(warmInput(),s+60000);
   if(r.model_id!==pin.model_id||r.status!=='scenarios_only')throw Error('M-D auxiliary model did not verify');
   setup.forecast_ms=performance.now()-s;
  }
 }catch(e){await close();throw e;}
 setup.total_ms=performance.now()-t;
 const journal=[],stats={computed:0,fallback:0,refined:0,expired:0,first_ms:[],final_ms:[]};
 return {i,stats,setup,journal,close,async choose(b,registered,revision,turnStart=performance.now(),legal=null){
  const z=await decide({b,i,ownTeam:registered[i],revision,watchdog:w,forecast,refine,deadlineMs:3000,budget:480,turnStart,...(legal?{legal}:{})});
  const r=z.record;stats[r.generic_fallback?'fallback':'computed']++;if(r.changed_from_actor)stats.refined++;if(r.expired)stats.expired++;
  if(r.first_valid_ms!=null)stats.first_ms.push(r.first_valid_ms);stats.final_ms.push(r.final_ms);
  journal.push({turn:b.turn,revision,...r});return z.choice;
 }};
}
module.exports={start};
