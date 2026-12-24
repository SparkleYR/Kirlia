'use strict';
// Experimental, synchronous portability adapter. This is NOT the shipped
// recovery controller or a product route. Every hypothetical native root uses
// the exact same runtime as the locally generated authoritative exercise.
const {performance}=require('node:perf_hooks'),{buildSample,menuPub}=require('../../tools/recovery_projection.cjs'),{createPosition}=require('../../tools/practice_native_position.cjs'),{actionWeights,status}=require('../../src/python/kirlia/simulator/manual-policy.cjs');
const {actions,key,menuMap,privateWorldBoard}=require('../../tools/recovery_actions.cjs'),{plan,projectionMatches,remapRow}=require('../../tools/recovery_slot_remap.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {OLD,CANDIDATE}=require('../native_migration/runtime.cjs');
const nativePins=[OLD,CANDIDATE];
const now=()=>performance.now();
function qualify(owner){
 if(!nativePins.includes(owner.runtime.revision)||owner.formatId!=='gen9championsvgc2026regmd')throw Error('Explicit supported M-D portability pin required');
 const s=status(owner);if(!s.ready)throw Error('Frozen actor provenance rejected: '+s.reason);return {...s,runtime:owner.runtime.revision,scope:'direct synchronous portability research only'};
}
function rank({owner,b,i,ownTeam,publicLines,revision,legal,deadlineMs=3000}){
 const started=now();if(!nativePins.includes(owner.runtime.revision)||!(b instanceof owner.sim.Battle)||![0,1].includes(i)||!Array.isArray(publicLines)||!Array.isArray(ownTeam)||ownTeam.length!==6||!Number.isSafeInteger(revision)||!Number.isFinite(deadlineMs)||deadlineMs<=0)throw Error('Wrong or mixed native actor input');
 if(publicLines.some(x=>typeof x!=='string'||/^\|(?:split|request|choice|sideupdate)\|/.test(x)))throw Error('Private protocol rejected');
 qualify(owner);const side=b.sides[i],menu=legal||arenaLegal(owner,b,i),r={revision,nativeRevision:owner.runtime.revision,chosen:null,status:'fallback',reason:null,mapped:0,ranked:0,slotRemapped:false,elapsedMs:null};
 const end=(reason,choice=null)=>({...r,chosen:choice,status:choice?'computed':'fallback',reason,elapsedMs:now()-started});
 if(side.requestState!=='move'||!menu.length)return end('no move phase');
 let world;
 try{
  const {sample,pub,unsupported}=buildSample({b,i,ownTeam,revision,lines:publicLines});
  if(!sample||unsupported)return end('unsupported public reconstruction: '+(unsupported||'unknown'));
  if(Object.values(sample.ledger.pokemon).some(side=>Object.values(side).some(mon=>mon.volatiles?.abilityflashfire||mon.volatiles?.flashfire)))return end('verified active Fire Boost requires separately qualified actor hydration');
  world=createPosition(owner,sample.scenario,sample.ledger,0);
  if(!(world instanceof owner.sim.Battle))throw Error('Mixed forward world refused');
  const projected=owner.legal(world,0).filter(c=>sample.scenario.allow_mega?.own||!c.includes('mega')),allowed=new Set(projected);
  const scored=[...actionWeights(owner,world,projected,sample.ledger)].filter(([c,w])=>allowed.has(c)&&Number.isFinite(w)).sort((a,z)=>z[1]-a[1]||a[0].localeCompare(z[0]));
  const nativeMap=menuMap(side,menu,menuPub(side,pub)),remap=plan(side,menu,pub),req={scenarios:[sample.scenario],ledger:sample.ledger},seen=new Set(),mapped=[];
  for(const [cmd] of scored){
    if(now()-started>=deadlineMs)return end('deadline');
    const semantic=actions(world.p1,cmd,privateWorldBoard(world));if(!semantic)continue;
    // Native retarget aliases may be accepted as commands, but a swallowed
    // Commander passenger is never a separately chosen damage target.
    if(semantic.some(a=>a.kind==='move'&&a.target_side==='foe'&&a.target===sample.ledger.interactions?.opponent?.partner))continue;
    const k=key(semantic);if(seen.has(k))continue;seen.add(k);r.ranked++;
    let real=nativeMap.get(k),didRemap=false;
    if(!real&&remap&&projectionMatches(req,remap)){real=remapRow(semantic,remap,req)?.choice||null;didRemap=!!real;}
    if(real&&!mapped.some(x=>x.command===real)&&menu.includes(real))mapped.push({command:real,didRemap});
    if(seen.size>=12)break;
  }
  r.mapped=mapped.length;if(!mapped.length)return end('no mapped legal ranked action');
  if(now()-started>=deadlineMs)return end('deadline');
  r.slotRemapped=mapped[0].didRemap;return end('frozen actor direct public projection',mapped[0].command);
 }catch(e){return end('actor reconstruction/scoring failure: '+e.message);}finally{world?.destroy();}
}
module.exports={qualify,rank};
