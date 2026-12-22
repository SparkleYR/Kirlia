'use strict';
// Fixed first-turn control: identical native initial board/prefix and frozen
// forecast across three policies. The actual game is never controlled here.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {owner,sim,ours,step,dex,rankPairs}=require('./strategy_eval.cjs');
const {DeadlineForecast,warmInput,decideSide}=require('./bench_clock_games.cjs');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {buildView}=require('./bench_public_view.cjs');
const {effective}=require('./practice_projection.cjs');
const {extractChannelMessages}=require('../out/engine/md/upstream/dist/sim/battle.js');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const {classes,replies,usable}=require('./practice_reply_search.cjs');
const pins=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const arms=['baseline','expanded','lean'];
const moduleFor={baseline:'bench_clock_games.cjs',expanded:'practice_reply_search.cjs',lean:'practice_lean_reply_search.cjs'};
// Independent reconstruction of the frozen baseline reply reservation; phase
// stage depths remain 2 then 4. Diagnostic only, never runs inside timer.
function baselineReplies(b,scenario){
 const legal=owner.legal(b,1).filter(c=>scenario.allow_mega?.opponent||!c.includes('mega'));
 const occupied=legal.filter(cmd=>cmd.split(',').every(token=>{
  const m=/^move \d+ (-?\d+)/.exec(token.trim());if(!m)return true;
  const loc=+m[1],target=(loc<0?b.p2:b.p1).active[Math.abs(loc)-1];
  return !!target&&!target.fainted&&!target.volatiles.commanding;
 }));
 const set=new Set(occupied.length?occupied:legal);
 const rank=style=>rankPairs(b,b.p2,style).filter(r=>set.has(r.choice));
 const ranked=rank('heuristic'),out=[];
 const add=c=>{if(c&&!out.includes(c))out.push(c);};
 add(ranked[0]?.choice);add(rank('defensive')[0]?.choice);add(rank('aggressive')[0]?.choice);
 for(const tag of ['guard','speed','positioning','redirection','setup','attack']){
  if(out.some(c=>classes(b,1,c).has(tag)))continue;
  add(ranked.find(r=>classes(b,1,r.choice).has(tag))?.choice);
  if(out.length>=4)break;
 }
 for(const r of ranked)if(out.length<4)add(r.choice);
 if(!out.length)add([...set][0]);
 return out.slice(0,4);
}
function coverage(req,arm,stage){
 return req.scenarios.map((sc,i)=>{
  const w=createPosition(owner,sc,req.ledger,i);
  try{
   const legal=usable(w,1,sc),selected=arm==='baseline'?baselineReplies(w,sc):replies(w,legal,arm==='lean');
   const observed=stage==='refined'?selected:stage==='screened'?(arm==='baseline'?selected.slice(0,2):selected):[];
   const tags=commands=>[...new Set(commands.flatMap(c=>[...classes(w,1,c)]))].sort();
   const available=tags(legal),tested=tags(observed);
   const strip=c=>c.replace(/ mega(?:x|y)?(?=,|$)/g,'');
   return {eligible_replies:legal.length,retained:observed.length,available,tested,omitted:available.filter(t=>!tested.includes(t)),
    paired_mega_available:legal.some(c=>c.includes(' mega')&&legal.includes(strip(c))),
    paired_mega_tested:observed.some(c=>c.includes(' mega')&&observed.includes(strip(c)))};
  }finally{w.destroy();}
 });
}
async function main(){
 const [models,db,panelPath,panelHash,out]=process.argv.slice(2);
 if(!out)throw Error('Usage: node tools/practice_lean_positions.cjs MODELS DB PANEL SHA OUTPUT_JSON');
 const bytes=fs.readFileSync(panelPath);if(hash(bytes)!==panelHash)throw Error('Wrong panel');
 if(owner.runtime.revision!==pins.simulator)throw Error('Wrong pinned simulator');
 const panel=JSON.parse(bytes),rows=[];
 const f=new DeadlineForecast({python:process.env.PYTHON||'python',models:path.resolve(models),database:path.resolve(db),manifestHash:pins.manifest_sha256,adapterTimeout:60000});
 try{
  const probe=await f.requestUntil(warmInput(),performance.now()+60000);if(probe.status!=='scenarios_only'||probe.model_id!==pins.model_id)throw Error('Wrong frozen model');
  for(const [index,row] of panel.rosters.entries()){
   const registered=[ours,row.team],ids=registered.map(t=>t.map(m=>sim.toID(m.species)));
   const b=new sim.Battle({formatid:owner.format().id,seed:[319,63301,4229,(63301*1237)%65536],send(){},p1:{name:'Practice',team:structuredClone(ours)},p2:{name:'Reference',team:structuredClone(row.team)}});
   try{
    step(b,['team 3614','team '+row.lead]);
    const start=performance.now(),lines=extractChannelMessages(b.log.join('\n'),[0])[0];
    const sample=effective({id:'frozen-'+row.id,...buildView(dex,b.p1,ids[1],lines),own_team:ours,opponent_preview:ids[1],seconds_remaining:18},lines,0);
    const observedHash=hash(JSON.stringify(sample)),projectMs=performance.now()-start;
    const begin=performance.now(),forecast=await f.requestUntil(sample,begin+60000),forecastMs=performance.now()-begin;
    if(forecast.status!=='scenarios_only'||!forecast.request?.joint||!forecast.request.scenarios?.length||forecast.model_id!==pins.model_id)
     throw Error('Fixed first turn lacks valid forecast: '+row.id);
    const requestHash=hash(JSON.stringify(forecast.request)),byArm=[];
    // Replay exactly the same cached request into the real decideSide legality
    // and deadline gate. Runtime is policy+mapping+projection, excluding shared
    // forecast preparation (recorded separately); identical fixed 5s cutoff.
    for(let a=0;a<arms.length;a++){
     const arm=arms[(a+index)%arms.length],w=new ClockWatchdog({policyModule:path.join(__dirname,moduleFor[arm])});
     try{
      await w.warm();w.invalidate(0);
      const cached={modelId:f.modelId,requestUntil:async raw=>{
       const corrected=effective({...raw,id:sample.id},lines,0);
       if(hash(JSON.stringify(corrected))!==observedHash)throw Error('Position input mismatch');
       return structuredClone(forecast);
      }};
      const r=await decideSide({b,s:b.p1,i:0,arm:'staged',registered,ids,forecast:cached,watchdog:w,deadlineMs:5000,budget:8192,
       secondsRemaining:18,decisionId:sample.id,stateRevision:0});
      if(!owner.legal(b,0).includes(r.choice))throw Error('Illegal result');
      byArm.push({arm,stage:r.stage,stage_timings:r.stage_timings,first_valid_ms:r.first_valid_ms,total_ms:r.total_ms,
       nodes:r.nodes,nodes_lower_bound:r.nodes_lower_bound,clock_expired:r.clock_expired,fallback:!!r.fallback,
       coverage:coverage(forecast.request,arm,r.stage)});
     }finally{await w.close();}
    }
    rows.push({roster:row.id,observation_sha256:observedHash,request_sha256:requestHash,worlds:forecast.request.scenarios.length,project_ms:projectMs,forecast_ms:forecastMs,arms:byArm});
   }finally{b.destroy();}
  }
 }finally{await f.shutdown();}
 fs.writeFileSync(out,JSON.stringify({panel_sha256:panelHash,deadline_ms:5000,budget:8192,seed:63301,own_lead:'3614',rows},null,2)+'\n',{flag:'wx'});
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={coverage};
