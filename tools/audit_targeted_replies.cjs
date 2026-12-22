'use strict';
// Offline only, frozen public/synthetic input from audit_targeted_sets.py.
// Compare depth-one search-only with the same 3 worlds and choose-count cap.
// This is a targeted development sensitivity test, NOT a win-rate estimate.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const path=require('node:path');
const {performance}=require('node:perf_hooks');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {createPosition,analyzeLive,value}=require('../src/python/kirlia/simulator/live-model.cjs');
const maxChoose=8192;
const seeds=[[71,3,1,321],[71,3,2,321],[7919,41,7,617],[611,17,4,313]];
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function labels(b,side,command){
 return command.split(',').flatMap((token,slot)=>{
  const m=/^move (\d+)(?: (-?\d+))?(?: (mega[xy]?))?$/.exec(token.trim());
  if(!m)return [];
  const loc=Number(m[2]||0),s=b.sides[side],a=s.active[slot];
  return [{actor:a.species.id,move:a.moveSlots[Number(m[1])-1].id,mega:!!m[3],
   target:loc>0?s.foe.active[loc-1]?.species.id:loc<0?s.active[-loc-1]?.species.id:null,
   target_side:loc>0?'foe':loc<0?'ally':null}];
 });
}
function targetMatch(caseId,actions){
 if(caseId==='opening-scarf')return actions.some(a=>a.actor==='regidrago'&&a.move==='dragonenergy')
   &&actions.some(a=>a.actor==='farigiraf'&&a.move==='helpinghand'&&a.target==='regidrago');
 return actions.some(a=>a.actor==='tyranitar'&&a.mega&&a.move==='highhorsepower'&&a.target==='heatran'&&a.target_side==='foe');
}
function controlledReply(caseId,actions){
 return targetMatch(caseId,actions) && (caseId==='opening-scarf'||actions.some(a=>a.actor==='farigiraf'&&a.move==='protect'));
}
function bounded(owner,request){
 const proto=owner.sim.Battle.prototype,old=proto.choose,limit=Error('choose cap');
 let nodes=0;const start=performance.now();
 proto.choose=function(...args){if(nodes>=maxChoose)throw limit;nodes++;return old.apply(this,args);};
 try{return {result:analyzeLive(owner,request),nodes,ms:performance.now()-start};}
 catch(e){return {error:e===limit?'choose cap':String(e.message),nodes,ms:performance.now()-start};}
 finally{proto.choose=old;}
}
function inspect(owner,caseId,request,run){
 return request.scenarios.map((s,i)=>{
  const b=createPosition(owner,s,request.ledger,i);
  try{
   const legal=owner.legal(b,1).map(command=>({command,actions:labels(b,1,command)}));
   const screened=run.result?.scenarios[i]?.responses;
   return {set:s.opponent.map(o=>({species:o.species,item:o.item,moves:o.moves,nature:o.nature,evs:o.evs})),
    foe_speed:b.p2.active.map(a=>({species:a.species.id,action_speed:a.getActionSpeed()})),
    legal_count:legal.length,legal_matching_target:legal.filter(r=>targetMatch(caseId,r.actions)).length,
    screened_count:screened?.length??null,
    screened_matching_target:screened?.filter(r=>targetMatch(caseId,r.actions.map(a=>({...a,mega:!!a.mega})))).length??null,
    controlled_reply:legal.find(r=>controlledReply(caseId,r.actions))?.command??null};
  }finally{b.destroy();}
 });
}
function branch(owner,request,ownCommand,foeCommand){
 if(!ownCommand||!foeCommand)return null;
 const s=request.scenarios[2],b=createPosition(owner,s,request.ledger,2);
 try{
  if(!owner.legal(b,0).includes(ownCommand)||!owner.legal(b,1).includes(foeCommand))return {illegal:true};
  const start=value(b,s.known_four);
  return seeds.map(seed=>{
   b.prng=new owner.sim.PRNG(seed);
   const w=owner.advanceBattle(b,[ownCommand,foeCommand]);
   try{
    return {seed,material:w.sides.map(side=>side.pokemon.map(mon=>({species:mon.species.id,hp:mon.hp,max_hp:mon.maxhp,fainted:mon.fainted}))),
     position_value_delta:value(w,s.known_four)-start,terminal:w.ended};
   }finally{w.destroy();}
  });
 }finally{b.destroy();}
}
function study(owner,input){
 const {case:caseId,baseline,alternative}=input;
 assert.deepEqual(baseline.ledger,alternative.ledger);
 assert.deepEqual(baseline.scenarios.slice(0,2),alternative.scenarios.slice(0,2));
 const bl=structuredClone(baseline.scenarios[2]),al=structuredClone(alternative.scenarios[2]);
 assert.deepEqual(bl.opponent[1],al.opponent[1]);delete bl.opponent;delete al.opponent;assert.deepEqual(bl,al);
 const a=bounded(owner,baseline),b=bounded(owner,alternative);
 const coverage={baseline:inspect(owner,caseId,baseline,a),alternative:inspect(owner,caseId,alternative,b)};
 const rank=run=>run.result?.recommendations.map(r=>({choice:r.choice,actions:r.actions,score:r.score}))??null;
 const selections={baseline:rank(a),alternative:rank(b)};
 const old=selections.baseline?.[0]?.choice,newChoice=selections.alternative?.[0]?.choice;
 const baseReply=coverage.baseline[2].controlled_reply,addedReply=coverage.alternative[2].controlled_reply;
 return {case:caseId,alternative_rank:input.alternative_rank,coverage,selections,
  budgets:{baseline:{nodes:a.nodes,ms:a.ms,error:a.error??null},alternative:{nodes:b.nodes,ms:b.ms,error:b.error??null}},
  controlled_one_ply:{
    // Same baseline command and common seeds across worlds. T3 lacks the named
    // reply in the baseline, so its comparable baseline cell must be null.
    baseline_policy_in_baseline_world:branch(owner,baseline,old,baseReply),
    baseline_policy_in_added_world:branch(owner,alternative,old,addedReply),
    alternative_policy_in_added_world:branch(owner,alternative,newChoice,addedReply)},
  limitations:'Two synthetic active pairs, no hidden reserves or private sets. Search-only depth 1, no exact Python execution model, one preselected development alternative. One-turn HP and utility, never full-game performance.'};
}
if(require.main===module){
 const input=fs.readFileSync(process.argv[2],'utf8');
 const rows=JSON.parse(input);
 assert.deepEqual(rows.map(r=>r.case),['opening-scarf','sand-tr-coverage']);
 const owner=new Simulator(path.resolve(__dirname,'../out/engine/md/upstream'),'gen9championsvgc2026regmd');
 console.log(JSON.stringify({input_sha256:hash(input),simulator_revision:owner.runtime.revision,max_choose_per_variant:maxChoose,common_seeds:seeds,
  rows:rows.map(row=>study(owner,row))},null,2));
}
module.exports={targetMatch,controlledReply};
