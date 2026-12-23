'use strict';
// Experimental alternative only; not imported by the ordinary offline CLI.
const fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {StableRoutes}=require('./recovery_availability_slots.cjs'),{decide}=require('./recovery_decision.cjs');
const pin=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
async function start(o){
 const refine=!!o['actor-first'],i=o['bot-side']==='trainer'?0:1,route=new StableRoutes({policyModule:require.resolve('./recovery_actor_policy.cjs'),budget:480,refine});
 let forecast=null,closing=null;const setup={},stats={computed:0,fallback:0,refined:0,expired:0,first_ms:[],final_ms:[]},journal=[];
 const close=()=>{
  if(closing)return closing;const t=performance.now();
  closing=Promise.allSettled([route.close(),forecast?.shutdown()]).then(z=>{
   setup.close_ms=performance.now()-t;setup.close_verified=z.every(r=>r.status==='fulfilled');
   if(z[0].status==='fulfilled')for(const slot of ['actor','verifier']){if(z[0].value[slot])setup[slot+'_close']=z[0].value[slot];}
   const err=z.find(r=>r.status==='rejected');if(err)throw err.reason;
  });return closing;
 };
 const t=performance.now();
 try{
  Object.assign(setup,await route.warm());
  if(refine){
   if(!fs.existsSync(path.join(o.models,'manifest.json'))||!fs.existsSync(o.database))throw Error('Matching verified M-D model required');
   const {DeadlineForecast,warmInput}=require('./bench_clock_games.cjs');const s=performance.now();
   forecast=new DeadlineForecast({python:process.env.PYTHON||'python',models:path.resolve(o.models),database:path.resolve(o.database),manifestHash:pin.manifest_sha256,adapterTimeout:60000});
   const r=await forecast.requestUntil(warmInput(),s+60000);
   if(r.model_id!==pin.model_id||r.status!=='scenarios_only')throw Error('M-D auxiliary model did not verify');
   setup.forecast_ms=performance.now()-s;
  }
 }catch(e){await close();throw e;}
 setup.total_ms=performance.now()-t;
 return {i,stats,setup,journal,close,async choose(b,registered,revision,turnStart=performance.now(),legal=null){
  if(closing)throw Error('Stable offline controller closed');
  const z=await decide({b,i,ownTeam:registered[i],revision,watchdog:route,forecast,refine,deadlineMs:3000,budget:480,turnStart,...(legal?{legal}:{})});
  const r={...z.record,...route.telemetry(revision)};
  if(r.native_calls!==(r.actor_native_calls??0)+(r.verifier_native_calls??0)||r.native_calls>480)throw Error('Stable native ledger mismatch');
  stats[r.generic_fallback?'fallback':'computed']++;if(r.changed_from_actor)stats.refined++;if(r.expired)stats.expired++;
  if(r.first_valid_ms!=null)stats.first_ms.push(r.first_valid_ms);stats.final_ms.push(r.final_ms);
  journal.push({turn:b.turn,revision,...r});return z.choice;
 }};
}
module.exports={start};
