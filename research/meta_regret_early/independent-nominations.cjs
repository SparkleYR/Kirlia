'use strict';
// Separate research-only migrated historical independent one-world grid.
// No frozen actor weights or private actual opposing fields are consulted.
const {performance}=require('node:perf_hooks');
const {buildSample,menuPub}=require('../../tools/recovery_projection.cjs');
const F=require('../md_rule_audit/flashfire_adapter.cjs');
const {value}=require('../../src/python/kirlia/simulator/live-model.cjs');
const {actions,key,menuMap,privateWorldBoard}=require('../../tools/recovery_actions.cjs');
const {plan,projectionMatches,remapRow}=require('../../tools/recovery_slot_remap.cjs');
const {rankPairs}=require('../meta_independent_next/ranker.cjs');
const {CANDIDATE}=require('../native_migration/runtime.cjs');
const {menu}=require('../meta_independent_next/raw-menu.cjs');
const now=()=>performance.now();
function grid(owner,b,check=()=>{}){
 const s=b.p1,legal=new Set(owner.legal(b,0)),foeLegal=new Set(owner.legal(b,1));
 const rows=[...new Set(['heuristic','aggressive','defensive'].flatMap(k=>rankPairs(b,s,k).filter(r=>legal.has(r.choice)).slice(0,3).map(r=>r.choice)))].slice(0,7);
 const columns=[...new Set(['aggressive','defensive','heuristic'].flatMap(k=>rankPairs(b,s.foe,k).filter(r=>foeLegal.has(r.choice)).slice(0,2).map(r=>r.choice)))].slice(0,5);
 if(!rows.length||!columns.length)return {ranked:[...legal].slice(0,1).map(command=>({command,score:null})),rows:rows.length,columns:columns.length,comparisons:0,degenerate:true};
 const root=owner.clone(b),ranked=[];let comparisons=0;
 try{for(const command of rows){
  const utilities=[];for(const reply of columns){
   check();root.prng=new owner.sim.PRNG([101,827,b.turn,513]);
   const work=owner.advanceBattle(root,[command,reply]);
   try{utilities.push(value(work,{own:true,opponent:true}));comparisons++;}finally{work.destroy();}
  }
  ranked.push({command,score:.6*utilities.reduce((a,b)=>a+b)/utilities.length+.4*Math.min(...utilities)});
 }check();return {ranked:ranked.sort((a,b)=>b.score-a.score||rows.indexOf(a.command)-rows.indexOf(b.command)),rows:rows.length,columns:columns.length,comparisons,degenerate:false};
 }finally{root.destroy();}
}
function rank({owner,b,i,ownTeam,publicLines,revision,legal,deadlineMs=3000,maxChoose=480}){
 const start=now();if(owner.runtime.revision!==CANDIDATE||owner.formatId!=='gen9championsvgc2026regmd'||!(b instanceof owner.sim.Battle)||![0,1].includes(i)||!Array.isArray(ownTeam)||ownTeam.length!==6||
 !Array.isArray(publicLines)||publicLines.some(x=>typeof x!=='string'||/^\|(?:split|request|choice|sideupdate|updatepoke)\|/.test(x))||!Array.isArray(legal)||!legal.length||
 !Number.isInteger(revision)||!Number.isInteger(maxChoose)||maxChoose<=0||!Number.isFinite(deadlineMs)||deadlineMs<=0)throw Error('Mixed native or nonpublic independent decision');
 const r={revision,nativeRevision:CANDIDATE,rankedMapped:[],status:'fallback',chosen:null,mapped:0,comparisons:0,rows:0,columns:0,boostProofs:[],nativeCalls:0};let nodes=0,world;
 const end=(reason,choice=null)=>({...r,rankedMapped:choice?r.rankedMapped:[],status:choice?'computed':'fallback',chosen:choice,reason,elapsedMs:now()-start,nativeCalls:nodes});
 const stale=Error('independent deadline'),cap=Error('independent native ceiling'),check=()=>{if(now()-start>=deadlineMs)throw stale;};
 const proto=owner.sim.Battle.prototype,orig=proto.choose;proto.choose=function(...args){check();if(nodes>=maxChoose)throw cap;nodes++;return orig.apply(this,args);};
 try{
  const side=b.sides[i],visible=menu(side.activeRequest);
  if(visible.length!==legal.length||new Set(legal).size!==visible.length||!visible.every(x=>legal.includes(x)))return end('non-public raw menu input refused');
  if(side.requestState!=='move')return end('move request unavailable');
  const {sample,pub,unsupported}=buildSample({b,i,ownTeam,revision,lines:publicLines});if(!sample||unsupported)return end('unsupported public reconstruction: '+(unsupported||'unknown'));
  const norm=F.normalize(publicLines),v=F.reduce(b.dex,norm.lines,i,ownTeam);if(norm.issues.length||v.issues.length)return end('unsupported Fire Boost public reconstruction');
  for(const [side,actual] of [['own','p'+(i+1)],['opponent','p'+(2-i)]]){
   for(const [species,row] of Object.entries(sample.ledger.pokemon[side]||{})){
    const vol={...row.volatiles};delete vol.abilityflashfire;delete vol.flashfire;delete vol.fireboost;
    const proof=v.records[actual]?.[species]?.volatiles?.flashfire;
    if(proof){vol.flashfire=proof;r.boostProofs.push({side,species,turn:proof.turn});}row.volatiles=vol;
   }
  }
  check();world=F.createPosition(owner,sample.scenario,sample.ledger,0);
  for(const proof of r.boostProofs){const x=world.sides[proof.side==='own'?0:1].active.find(m=>m?.species.id===proof.species);if(!x?.volatiles.flashfire)throw Error('Missing witnessed Fire Boost');}
  const g=grid(owner,world,check);r.rows=g.rows;r.columns=g.columns;r.comparisons=g.comparisons;
  if(g.degenerate)return end('historical independent grid degenerate');
  const nativeMap=menuMap(side,legal,menuPub(side,pub)),remap=plan(side,legal,pub),req={scenarios:[sample.scenario],ledger:sample.ledger};
  const mapped=[],seen=new Set();
  for(const q of g.ranked){
   check();const a=actions(world.p1,q.command,privateWorldBoard(world));if(!a||seen.has(key(a)))continue;seen.add(key(a));
   let c=nativeMap.get(key(a));
   if(!c&&remap&&projectionMatches(req,remap))c=remapRow(a,remap,req)?.choice||null;
   // Updated public native menu is the sole raw legality authority. Under
   // dynamic Imprison an inferred menu may still contain a disabled move;
   // choose next fully scored *mapped* row, never normalize the target alias.
   if(c&&legal.includes(c)&&!mapped.includes(c)){mapped.push(c);r.rankedMapped.push({command:c,score:q.score});}
  }
  r.mapped=mapped.length;check();return mapped.length?end('complete corrected public independent grid',mapped[0]):end('no exact mapped legal evaluated choice');
 }catch(e){return end(e===stale?'deadline':e===cap?'native ceiling':'independent public reconstruction/scoring failure: '+e.message);}
 finally{world?.destroy();proto.choose=orig;}
}
module.exports={grid,rank};
