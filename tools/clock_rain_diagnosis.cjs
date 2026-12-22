'use strict';
// A previously examined synthetic development case, NOT the sealed clock panel.
// Default command verifies the already-completed result without simulator work.
// Optional --rerun executes only its first/second-ply and staged diagnostic.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {fixtures,utility}=require('./audit_pruning.cjs');
const ROOT=path.resolve(__dirname,'..');
const SAVED=path.join(ROOT,'tests/fixtures/engine/md-rain-horizon-diagnosis.json');
const FROZEN_REVISION='745508052ffb4cd5ce04ad9660c41e7b8a925231';
const LIVE_MODEL_PATH='src/python/kirlia/simulator/live-model.cjs';
const FROZEN_LIVE_MODEL_SHA='2cf61a267af60831239adb4188ef447b133fe5eef6018b6e4e1d2fb51fd9174b';
const FROZEN_ARTIFACT_SHA='7e681f5d6be9cdbb4d56c5e666c9568e4648bf2a245a6122f728f4be6d8cc094';
const sha=x=>createHash('sha256').update(x).digest('hex');
const approx=(a,b,label)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-9,`${label}: ${a} != ${b}`);
function fixture(saved){return fixtures.find(f=>f.id===saved.fixture);}
function terminalSubset(saved,row,cols){
 const values=saved.terminal_continuations[row];
 assert.ok(cols.every(c=>Array.isArray(values[c])&&values[c].length===saved.terminal_seeds.length));
 return utility(Object.fromEntries(cols.map(c=>[c,values[c]])));
}
function readFrozenArtifact(){
 const bytes=fs.readFileSync(SAVED);
 assert.equal(sha(bytes),FROZEN_ARTIFACT_SHA,'Saved historical diagnostic literal bytes differ');
 return JSON.parse(bytes);
}
function verifySaved(saved=readFrozenArtifact(),{requireCurrentSource=false}={}){
 assert.deepEqual(saved,readFrozenArtifact(),'Supplied diagnosis differs from the pinned artifact');
 const f=fixture(saved);assert.ok(f,'Missing known development fixture');
 assert.equal(sha(JSON.stringify(f)),saved.fixture_sha256);
 // The stored evidence belongs to the earlier published revision, not
 // later maintenance source. Default mode verifies saved arithmetic and
 // provenance, while any simulation rerun still demands exact source bytes.
 assert.equal(saved.live_model_sha256,FROZEN_LIVE_MODEL_SHA);
 const current=sha(fs.readFileSync(path.join(ROOT,LIVE_MODEL_PATH)));
 const current_source_matches=current===saved.live_model_sha256;
 if(requireCurrentSource)assert.ok(current_source_matches,'Rerun requires the exact frozen source at '+FROZEN_REVISION);
 let historical_source_status=current_source_matches?'current_source_exact':'recorded_frozen_hash_only';
 if(!current_source_matches){
  let historical=null;
  try{historical=execFileSync('git',['-C',ROOT,'show',FROZEN_REVISION+':'+LIVE_MODEL_PATH],{stdio:['ignore','pipe','ignore']});}
  catch{/* Shallow CI checkout may not contain historical Git objects. */}
  if(historical){
   assert.equal(sha(historical),FROZEN_LIVE_MODEL_SHA,'Historical Git source differs from frozen digest');
   historical_source_status='historical_git_source_exact';
  }
 }
 const policy=fs.readFileSync(path.join(ROOT,'tools/clock_policy.cjs'));
 assert.equal(sha(policy),saved.clock_policy_counter_hook_sha256);
 assert.equal(sha(policy.toString('utf8').replace('  options.onNode?.();\n','')),saved.clock_policy_diagnostic_sha256);
 const d=saved.diagnostic,screened=d.originalDepth1.replies.map(r=>r.choice);
 const actual=Object.keys(saved.terminal_continuations[d.controlledTargets[0].row]);
 const plausible=actual.filter(c=>!(/move \d+ -[12]/.test(c)));
 assert.deepEqual([actual.length,plausible.length,screened.length],[24,15,8]);
 assert.equal(d.originalDepth1.top[0],'move 2, move 3');
 assert.equal(d.originalDepth2.top[0],'move 2, move 3');
 for(const row of d.controlledTargets){
  for(const [key,cols] of [['terminalScreened',screened],['terminalAll',actual],['terminalPlausible',plausible]]){
   const score=terminalSubset(saved,row.row,cols);
   approx(score.lower,row[key].lower,row.row+' '+key);
   approx(score.upper,row[key].upper,row.row+' '+key);
  }
  const vals=Object.values(saved.terminal_continuations[row.row]).flat();
  assert.ok(vals.every(x=>x===0||x===1||x===.5),'Unexpected censored or invalid terminal outcome');
 }
 const q=saved.reply_diversity;
 assert.deepEqual(q.defaultSubset.replies,q.reservedGuardSwitchSubset.replies);
 for(const subset of [q.defaultSubset,q.reservedGuardSwitchSubset])for(const row of subset.results){
  const result=terminalSubset(saved,row.row,subset.replies.map(r=>r.choice));
  approx(result.lower,row.terminalRobust.lower,'four-reply terminal utility');
 }
 return {fixture:f.id,fixture_sha256:saved.fixture_sha256,artifact_sha256:FROZEN_ARTIFACT_SHA,frozen_revision:FROZEN_REVISION,current_source_matches,historical_source_status,verified_terminal_continuations:d.controlledTargets.length*actual.length*saved.terminal_seeds.length,
  reply_counts:d.replies,candidates:d.controlledTargets.map(r=>({row:r.row,
   immediate_screened:r.immediateScreenedWeighted.robust,terminal_same_screen:r.terminalScreened.lower,
   terminal_all:r.terminalAll.lower})),
  scope:'Saved synthetic terminal arithmetic verified from finite trajectories; no policy search ran.'};
}
function checkTerminalAudit(saved,file){
 const row=fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse).find(r=>r.position===saved.fixture);
 assert.ok(row,'No requested fixture in terminal audit');assert.equal(row.fixtureHash,saved.fixture_sha256);
 assert.equal(row.liveModelSha256,saved.live_model_sha256);assert.deepEqual(row.seeds,saved.terminal_seeds);
 assert.equal(row.turnCap,saved.terminal_turn_cap);
 for(const [command,values] of Object.entries(saved.terminal_continuations)){
  assert.deepEqual(row.rows.find(r=>r.row===command)?.outcomes,values,'Terminal trajectory drift for '+command);
 }
 return {terminal_replay:'exact selected-row outcomes matched'};
}
function rerun(saved){
 const {owner,sim,analyzeLive,withoutActor}=require('./strategy_eval.cjs');
 const {createPosition,value}=require('../src/python/kirlia/simulator/live-model.cjs');
 const {runPolicy}=require('./clock_policy.cjs');
 const f=fixture(saved),req={joint:true,depth:1,ledger:f.ledger,scenarios:[f.scenario]};
 const manualReq={...req,scenarios:[{...f.scenario,use_actor:true}]};
 const d=saved.diagnostic,targets=d.controlledTargets.map(r=>r.row);
 const variants=[['originalDepth1',analyzeLive(owner,req)],
  ['originalDepth2',analyzeLive(owner,{...req,depth:2})],['manualSearchOnlySeparate',withoutActor(owner,manualReq)]];
 for(const [name,result] of variants){
  assert.deepEqual(result.recommendations.map(r=>r.choice),d[name].top,name+' recommendation drift');
  assert.deepEqual(result.scenarios[0].responses.map(r=>r.choice),d[name].replies.map(r=>r.choice),name+' reply screen drift');
  const map=new Map([...result.search.candidate_evidence,...result.recommendations].map(r=>[r.choice,r]));
  for(const target of d[name].candidates){
   const row=map.get(target.choice);assert.ok(row,'Retained candidate missing');
   approx(row.mean,target.mean,name+' mean');approx(row.worst,target.worst,name+' worst');
   if(target.final!==undefined)approx(row.score??row.final_score,target.final,name+' final utility');
   if(target.reason)assert.equal(row.reason,target.reason,name+' reason drift');
  }
 }
 const b=createPosition(owner,f.scenario,f.ledger);
 try{
  const actual=owner.legal(b,1),plausible=actual.filter(c=>!(/move \d+ -[12]/.test(c)));
  const screen=d.originalDepth1.replies.map(r=>r.choice),weights=new Map(d.originalDepth1.replies.map(r=>[r.choice,r.weight]));
  const start=value(b,f.scenario.known_four);
  const ply=(row,cols,weighted)=>{
   const vals=[];
   for(const reply of cols)for(let s=0;s<2;s++){
    b.prng=new sim.PRNG([71,1,s+1,321]);
    const work=owner.advanceBattle(b,[row,reply]);
    try{vals.push({gain:value(work,f.scenario.known_four)-start,w:weighted?weights.get(reply):1});}finally{work.destroy();}
   }
   const mean=vals.reduce((s,x)=>s+x.gain*x.w,0)/vals.reduce((s,x)=>s+x.w,0),worst=Math.min(...vals.map(x=>x.gain));
   return {mean,worst,robust:.65*mean+.35*worst};
  };
  for(const r of d.controlledTargets)for(const [key,cols,weighted] of [
    ['immediateScreenedWeighted',screen,true],['immediateScreenedUniform',screen,false],
    ['immediateAllUniform',actual,false],['immediatePlausibleUniform',plausible,false]]){
   const result=ply(r.row,cols,weighted);
   for(const field of ['mean','worst','robust'])approx(result[field],r[key][field],r.row+' '+key+' '+field);
  }
  for(const subset of ['defaultSubset','reservedGuardSwitchSubset']){
   const rows=saved.reply_diversity[subset];
   for(const r of rows.results)approx(ply(r.row,rows.replies.map(x=>x.choice),false).robust,r.immediateRobust,subset);
  }
 }finally{b.destroy();}
 const emitted=[];
 const result=runPolicy(manualReq,'staged',r=>emitted.push({stage:r.stage,nodes:r.nodes,
  actions:r.actions.map(a=>({actor:a.actor,move:a.move,target:a.target,switch_to:a.switch_to})),score:r.score}));
 assert.equal(result.complete,d.stagedComplete);
 for(const [i,r] of emitted.entries()){
  const prior=d.staged[i];
  assert.equal(r.stage,prior.stage);assert.equal(r.nodes,prior.nodes);
  assert.deepEqual(JSON.parse(JSON.stringify(r.actions)),prior.actions);
  if(prior.score!==undefined)approx(r.score,prior.score,r.stage);
 }
 assert.equal(emitted.length,d.staged.length);
 return {first_ply_second_ply_and_staged:'same recommendation, score and node outputs matched',target_rows:targets.length};
}
if(require.main===module){
 const saved=readFrozenArtifact(),result=verifySaved(saved,{requireCurrentSource:process.argv.includes('--rerun')});
 const ix=process.argv.indexOf('--terminal-audit');
 if(ix>=0){assert.ok(process.argv[ix+1],'Supply JSONL terminal audit path');Object.assign(result,checkTerminalAudit(saved,process.argv[ix+1]));}
 if(process.argv.includes('--rerun'))Object.assign(result,rerun(saved));
 console.log(JSON.stringify(result,null,2));
}
module.exports={verifySaved,checkTerminalAudit};
