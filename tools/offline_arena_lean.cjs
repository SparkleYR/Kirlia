'use strict';
// Optional LOCAL opponent. The human never sees recommendations, and the Python
// worker only receives the bot's sheet, six visible species and public prefix.
const fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks');
const pinned=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
async function start(o){
 const models=path.resolve(o.models),database=path.resolve(o.database);
 if(!fs.existsSync(path.join(models,'manifest.json'))||!fs.existsSync(database))throw Error('Experimental lean opponent needs the verified local model manifest and M-D database. Omit --lean, --models and --database to use the offline rule opponent.');
 const {DeadlineForecast,warmInput,decideSide}=require('./bench_clock_games.cjs');
 const {ClockWatchdog}=require('./clock_watchdog.cjs');
 const {practiceForecast}=require('./practice_match.cjs');
 const f=new DeadlineForecast({python:process.env.PYTHON||'python',models,database,manifestHash:pinned.manifest_sha256,adapterTimeout:60000});
 const w=new ClockWatchdog({policyModule:require.resolve('./practice_lean_reply_search.cjs')});
 const close=()=>Promise.all([w.close(),f.shutdown()]);const stats={computed:0,fallback:0};
 try{
  const probe=await f.requestUntil(warmInput(),performance.now()+60000);
  if(probe.status!=='scenarios_only'||probe.model_id!==pinned.model_id)throw Error('Wrong frozen model or M-D database');
  await w.warm();
 }catch(e){await close();throw Error('Experimental lean setup failed: '+e.message);}
 return {stats,close,async choose(b,registered,rev){
  const i=1;w.invalidate(rev);
  const {board,publicLines}=require('./offline_arena.cjs'),{six}=board(publicLines(b));
  // Never pass even the human's registration array to the planner boundary.
  const r=await decideSide({b,s:b.p2,i,arm:'staged',registered:[null,registered[i]],
   ids:[six.p1.map(s=>b.dex.toID(s)),six.p2.map(s=>b.dex.toID(s))],forecast:practiceForecast(f,b,i,()=>{}),watchdog:w,
   deadlineMs:5000,budget:8192,secondsRemaining:18,decisionId:'arena-'+rev,stateRevision:rev});
  stats[r.fallback?'fallback':'computed']++;
  await f.drain();await w.drain();return r.choice;
 }};
}
module.exports={start};
