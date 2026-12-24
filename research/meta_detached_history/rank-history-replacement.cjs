'use strict';
// Detached SeatView -> entirely hypothetical JS native world. This adapter
// never receives an authoritative local or Rust Battle. T1/T2 BOUNDED QUALIFICATION ONLY.
const {performance}=require('node:perf_hooks'),{project}=require('./project-history-replacement.cjs');
const F=require('../md_rule_audit/flashfire_adapter.cjs'),{actionWeights,status}=require('../../src/python/kirlia/simulator/manual-policy.cjs');
const {actions,key,menuMap,privateWorldBoard}=require('../../tools/recovery_actions.cjs'),{grid}=require('../meta_independent_next/independent.cjs'),{CANDIDATE}=require('../native_migration/runtime.cjs');
const {plan,projectionMatches,remapRow}=require('../../tools/recovery_slot_remap.cjs'),{menuPub}=require('../../tools/recovery_projection.cjs');
function rank({owner,frame,revision,policy,deadlineMs=3000,maxChoose=480}){
 if(!['actor','independent'].includes(policy)||!Number.isFinite(deadlineMs)||deadlineMs<=0||!Number.isInteger(maxChoose)||maxChoose<=0)throw Error('Invalid detached policy budget');
 const began=performance.now(),r={revision,nativeRevision:CANDIDATE,policy,status:'fallback',chosen:null,reason:null,ranked:0,mapped:0,slotRemapped:false,rows:0,columns:0,comparisons:0,nativeCalls:0,boostProofs:[]};
 let world,calls=0;const end=(reason,chosen=null)=>({...r,status:chosen?'computed':'fallback',chosen,reason,nativeCalls:calls,elapsedMs:performance.now()-began});
 const timeout=Error('deadline'),cap=Error('native ceiling'),check=()=>{if(performance.now()-began>=deadlineMs)throw timeout;};
 if(owner.runtime.revision!==CANDIDATE)throw Error('Mixed native detached policy');
 const proto=owner.sim.Battle.prototype,orig=proto.choose;proto.choose=function(...args){check();if(calls>=maxChoose)throw cap;calls++;return orig.apply(this,args);};
 try{
  if(policy==='actor'){const q=status(owner);if(!q.ready)return end('frozen actor provenance unavailable');}
  const {sample,pub,own,lines,legal}=project(owner,frame,revision);check();
  const norm=F.normalize(lines),view=F.reduce(owner.sim.Dex.mod('champions'),norm.lines,frame.seat,frame.ownRegistration);
  if(norm.issues.length||view.issues.length)return end('unsupported Fire Boost proof');
  for(const [side,actual] of [['own','p'+(1+frame.seat)],['opponent','p'+(2-frame.seat)]])for(const [species,row] of Object.entries(sample.ledger.pokemon[side]||{})){
   const vol={...row.volatiles};delete vol.abilityflashfire;delete vol.flashfire;delete vol.fireboost;
   const proof=view.records[actual]?.[species]?.volatiles?.flashfire;
   if(proof){vol.flashfire=proof;r.boostProofs.push({side,species,turn:proof.turn});}row.volatiles=vol;
  }
  world=F.createPosition(owner,sample.scenario,sample.ledger,0);check();
  for(const proof of r.boostProofs){const x=world.sides[proof.side==='own'?0:1].active.find(m=>m?.species.id===proof.species);if(!x?.volatiles.flashfire)throw Error('Missing witnessed Fire Boost');}
  let scored;
  if(policy==='actor'){
   const projected=owner.legal(world,0).filter(c=>sample.scenario.allow_mega?.own||!c.includes('mega')),allowed=new Set(projected);
   scored=[...actionWeights(owner,world,projected,sample.ledger)].filter(([c,w])=>allowed.has(c)&&Number.isFinite(w)).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([command,score])=>({command,score}));
  }else{
   const g=grid(owner,world,check);r.rows=g.rows;r.columns=g.columns;r.comparisons=g.comparisons;if(g.degenerate)return end('historical independent grid degenerate');
   scored=g.ranked;
  }
  const nativeMap=menuMap(own,legal,menuPub(own,pub)),remap=plan(own,legal,pub),req={scenarios:[sample.scenario],ledger:sample.ledger},seen=new Set(),mapped=[];
  for(const q of scored){
   check();const semantic=actions(world.p1,q.command,privateWorldBoard(world));if(!semantic)continue;
   const k=key(semantic);if(seen.has(k))continue;seen.add(k);r.ranked++;
   let real=nativeMap.get(k),didRemap=false;if(!real&&remap&&projectionMatches(req,remap)){real=remapRow(semantic,remap,req)?.choice||null;didRemap=!!real;}
   if(real&&!mapped.some(x=>x.command===real)&&legal.includes(real))mapped.push({command:real,didRemap});
   if(policy==='actor'&&seen.size>=12)break;
  }
  r.mapped=mapped.length;if(!mapped.length)return end('no exact mapped legal ranked action');
  check();r.slotRemapped=mapped[0].didRemap;return end('detached bounded public-history projection',mapped[0].command);
 }catch(e){return end(e===timeout?'deadline':e===cap?'native ceiling':e.message);}
 finally{world?.destroy();proto.choose=orig;}
}
module.exports={rank};
