'use strict';
// Future corrected teacher driver, NOT executed until every qualified
// provider/controller prerequisite holds. Pure paired inference/evaluation
// interface. Actual synthetic source registrations stay inside evaluator
// Controller; a policy receives only detached own/public request and raw menu.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),{performance}=require('node:perf_hooks');
const PIN='7aa073fb2e466ad984fa24619312f87e42543a46';
const REQUIRED=['correctedNativeParity','commanderTargetSemantics','fireBoostProjection','imprisonInvalidChoice','rawMenuAliases','publicActorCompatibility','publicIndependentCompatibility','publicOnlyIsolation','seedForkEquivalence'];
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const now=()=>performance.now(),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),avg=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
function qualification(q,base=process.cwd()){
 if(q?.schema!=='teacher-regeneration-7aa-qualified-provider-v1'||q.nativePin!==PIN||q.backend!=='matched-js-native'||q.scope!=='local-synthetic-practice-teacher')throw Error('Unqualified corrected teacher provider');
 for(const k of REQUIRED){
  const p=q.proofs?.[k];if(!p?.passed||typeof p.path!=='string'||!/^([0-9a-f]{64})$/.test(p.sha256))throw Error('Missing qualification proof '+k);
  const f=path.resolve(base,p.path);if(crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')!==p.sha256)throw Error('Qualification artifact hash differs '+k);
 }
 return true;
}
function safeView(v){
 const c=v?.context,q=v?.ownRequest,raw=v?.rawLegal,seat=v?.seat;
 const keys=(x,allowed)=>!!x&&typeof x==='object'&&Object.keys(x).every(k=>allowed.includes(k));
 const ownFields=['species','baseSpecies','types','hp','maxhp','alive','status','ability','item','boosts','storedStats','moves','commanding','fresh','stall','level','active'];
 const ownOK=keys(c?.own,['pokemon','active_slots','active_moves','request_state'])&&Array.isArray(c.own.pokemon)&&c.own.pokemon.every(p=>keys(p,ownFields));
 const requestOK=keys(q,['active','side','forceSwitch','teamPreview','maxChosenTeamSize','wait','noCancel','update'])&&keys(q?.side,['name','id','pokemon','noCancel'])&&
  Array.isArray(q.side.pokemon)&&q.side.pokemon.every(x=>keys(x,['ident','details','condition','active','stats','moves','baseAbility','item','pokeball','ability','commanding','reviving','teraType','terastallized']))&&
  (!q.active||Array.isArray(q.active)&&q.active.every(x=>x===null||keys(x,['moves','maybeDisabled','maybeLocked','trapped','maybeTrapped','canMegaEvo','canMegaEvoX','canMegaEvoY','canUltraBurst','canZMove','canDynamax','maxMoves','canTerastallize'])));
 if(!ownOK||!requestOK)throw Error('unverified public-own schema; no hidden or extra request fields');
 if(![0,1].includes(seat)||!c||c.seat!==seat||Object.keys(c).sort().join('|')!=='own|own_registration|public_prefix|seat'||!Array.isArray(c.own_registration)||c.own_registration.length!==6||
 !Array.isArray(c.public_prefix)||c.public_prefix.some(l=>typeof l!=='string'||/^\|(split|request|sideupdate|updatepoke|choice)\|/.test(l))||
 q?.side?.id!=='p'+(seat+1)||!Array.isArray(raw)||!raw.length||new Set(raw).size!==raw.length||raw.some(x=>typeof x!=='string'))throw Error('invalid detached public own policy view');
 // Whitelist only acting side's own native exact request, context, menu.
 // Any unrelated evaluator hidden object is not copied/read.
 return {seat,context:structuredClone(c),ownRequest:structuredClone(q),rawLegal:[...raw]};
}
function fingerprint(v){const x=safeView(v);return sha([x.context,x.ownRequest,[...x.rawLegal].sort()]);}
function salt(block,phase,seat,policy){
 return crypto.createHash('sha256').update(JSON.stringify(['teacher-regen-public-policy-salt-v1',block,phase,seat,policy])).digest('hex');
}
async function checked(provider,view,{policy,revision,prepareMs=0,policySalt,allowFallback=true}){
 const v=safeView(view),remaining=3000-prepareMs,start=now();
 if(remaining<=0)return {ok:false,reason:'own-public-menu-clock'};
 // Qualified provider is responsible for enforcing a true worker/native
 // budget and returning no stale computation. Measure observed elapsed too.
 const z=await provider.choose(v,{policy,revision,policySalt,deadlineMs:remaining,nativeBudget:480});
 const ms=now()-start+prepareMs;
 if(ms>=3000||!z||z.stateRevision!==revision||z.nativeRevision!==PIN||!Number.isInteger(z.nativeCalls)||z.nativeCalls<0||z.nativeCalls>480||!v.rawLegal.includes(z.chosen))return {ok:false,reason:'invalid/late/unmapped public provider result',elapsedMs:ms};
 if(z.status!=='computed'&&!(allowFallback&&z.status==='fallback'&&z.qualifiedPublicFallback===true))return {ok:false,reason:'unsupported or unqualified public fallback',elapsedMs:ms};
 return {ok:true,raw:z.chosen,status:z.status,nativeCalls:z.nativeCalls,elapsedMs:ms};
}
async function read(controller){
 const t=now(),p=await controller.prepare();const elapsedMs=now()-t;
 if(p.nativeRevision!==PIN||!Array.isArray(p.phase)||p.phase.length!==2||!Array.isArray(p.views)||p.views.length!==2)throw Error('mixed or invalid public controller');
 return {elapsedMs,phase:[...p.phase],views:p.views.map((v,i)=>p.phase[i]?safeView(v):null),terminal:!!p.terminal};
}
async function reselect({worlds,seat,provider,nominator,id,sourceDigest,nextRevision}){
 const roots=await Promise.all(worlds.map(read)),focal=roots.map(r=>r.views[seat]);
 if(roots.some(r=>r.terminal||r.phase[0]!=='move'||r.phase[1]!=='move')||focal.some(v=>!v))return {status:'abstain',reason:'no simultaneous move root'};
 if(focal.some(v=>fingerprint(v)!==sourceDigest))return {status:'abstain',reason:'fresh world public prefix differs'};
 const anchorSalt=salt(id,0,seat,'actor-anchor'),a=[];
 for(const [i,v] of focal.entries())a.push(await checked(provider,v,{policy:'actor',revision:nextRevision(),prepareMs:roots[i].elapsedMs,policySalt:anchorSalt,allowFallback:false}));
 if(a.some(x=>!x.ok)||new Set(a.map(x=>x.raw)).size!==1)return {status:'abstain',reason:'qualified actor unavailable or public-identical anchors disagree',anchors:a};
 const anchor=a[0].raw,slates=[];
 for(const v of focal){
  const r=await nominator(v.context,[...v.rawLegal],anchor);
  if(!Array.isArray(r?.commands)||r.commands.length<2||r.commands.length>6||new Set(r.commands).size!==r.commands.length||r.commands[0]!==anchor||r.commands.some(c=>!v.rawLegal.includes(c)))return {status:'abstain',reason:'no exact common public slate'};
  slates.push({commands:r.commands,sources:r.sources??[]});
 }
 if(!eq(slates[0],slates[1]))return {status:'abstain',reason:'public-identical fresh worlds yield differing slate'};
 return {status:'ready',anchor,commands:slates[0].commands,sources:slates[0].sources,rootFingerprints:roots.map(r=>r.views.map(fingerprint)),rootPhases:roots.map(r=>r.phase),anchors:a};
}
async function apply(controller,raw){
 // Controller must not translate target aliases, use "default", or infer a
 // replacement command after native rejection (dynamic Imprison included).
 const z=await controller.apply(raw);
 if(!z?.ok)throw Error('native raw command rejected: '+(z?.reason||'unverified invalid choice'));
 return z;
}
async function branch({controller,root,worldIndex,seat,action,reply,block,provider,policy,nextRevision,maxPhases=240}){
 let b,step=0,cost=0,decisions=0,fallbacks=0;
 try{
  b=await controller.fork(block.rng);
  const prep=await read(b);
  if(!eq(prep.phase,root.rootPhases[worldIndex])||!eq(prep.views.map(fingerprint),root.rootFingerprints[worldIndex]))throw Error('seeded fork changed public request or exact menu');
  const c=[null,null];c[seat]=action;c[1-seat]=reply;
  for(let j=0;j<2;j++)if(!prep.views[j].rawLegal.includes(c[j]))throw Error('root command not in exact raw alias menu');
  await apply(b,c);step++;
  while(step<maxPhases){
   const state=await b.status();
   if(state.ended){if(![null,0,1].includes(state.winnerSeat)||!state.publicTranscriptHash)throw Error('unverified terminal evaluator result');return {complete:true,outcome:state.winnerSeat===null?.5:state.winnerSeat===seat?1:0,steps:step,nativeCalls:cost,decisions,fallbacks,terminal:state.publicTranscriptHash};}
   const p=await read(b),commands=[null,null];
   // Both own views detached before either policy is called or command committed.
   for(let j=0;j<2;j++)if(p.phase[j]){
    const name=j===seat?'actor':policy,z=await checked(provider,p.views[j],{policy:name,revision:nextRevision(),prepareMs:p.elapsedMs,policySalt:salt(block.continuationSalt,step,j,name)});
    if(!z.ok)throw Error('public continuation unsupported: '+z.reason);
    commands[j]=z.raw;decisions++;cost+=z.nativeCalls;fallbacks+=Number(z.status==='fallback');
   }
   await apply(b,commands);step++;
  }
  return {complete:false,outcome:null,reason:'native phase cap',steps:step,nativeCalls:cost,decisions,fallbacks};
 }catch(e){return {complete:false,outcome:null,reason:e.message,steps:step,nativeCalls:cost,decisions,fallbacks};}
 finally{if(b)await b.close();}
}
function reduce(worlds,commands,schedule){
 if(worlds.length!==2||new Set(commands).size!==commands.length||new Set(schedule.map(b=>b.block)).size!==schedule.length||worlds.some(w=>new Set(w.cells.map(c=>c.block+'|'+c.command)).size!==w.cells.length))throw Error('invalid duplicate paired cell evidence');
 const blocks=schedule.filter(block=>worlds.length===2&&worlds.every(w=>commands.every(command=>w.cells.some(c=>c.block===block.block&&c.command===command&&c.result.complete&&[0,.5,1].includes(c.result.outcome)))));
 const counts=[0,1].map(p=>blocks.filter(b=>b.policyStratum===p).length),eligible=blocks.length>=8&&counts.every(n=>n>=4),anchor=commands[0];
 const rate=vals=>{const a=[0,1].map(p=>avg(vals.filter((_,j)=>blocks[j].policyStratum===p)));return a.some(v=>v===null)?null:.65*avg(a)+.35*Math.min(...a);};
 const rows=commands.map(command=>{
  const marks=worlds.map(w=>{
   const vals=blocks.map(b=>w.cells.find(c=>c.block===b.block&&c.command===command).result.outcome),
    base=blocks.map(b=>w.cells.find(c=>c.block===b.block&&c.command===anchor).result.outcome);
   const r=rate(vals),a=rate(base),diff=vals.map((v,i)=>v-base[i]);
   return {samples:blocks.length,robust:r,anchorRobust:a,delta:r===null||a===null?null:r-a,pairedNet:diff.reduce((x,y)=>x+y,0),pairedWon:diff.filter(x=>x>0).length,pairedLost:diff.filter(x=>x<0).length,pairedTie:diff.filter(x=>x===0).length,blockValues:vals,anchorValues:base};
  });
  return {command,worlds:marks,eligible,target:eligible?Math.min(...marks.map(x=>x.robust)):null};
 });
 const winner=eligible?rows.slice(1).filter(r=>r.worlds.every(w=>w.delta>=.125&&w.pairedNet>=3)).sort((a,b)=>Math.min(...b.worlds.map(w=>w.delta))-Math.min(...a.worlds.map(w=>w.delta))||a.command.localeCompare(b.command))[0]:null;
 return {labels:rows,preferred:winner?.command??null,blockCount:blocks.length,blockIndices:blocks.map(x=>x.block),policyBlockCounts:counts,abstainReason:winner?null:!eligible?'insufficient jointly complete fresh terminal evidence':'no robust positive paired advantage'};
}
async function runLabelCell({cell,worlds,provider,nominator,qual,qualificationBase,revision=0}){
 qualification(qual,qualificationBase);
 if(cell.split==='evaluate')throw Error('Historical evaluation outcome labels remain sealed; use separate preregistered assessment driver');
 if(cell.migrationStatus!=='fresh-paired-public-source-ready'||!Array.isArray(worlds)||worlds.length!==2||cell.schedule?.length!==16||new Set(cell.schedule.map(b=>b.block)).size!==16||new Set(cell.schedule.map(b=>JSON.stringify(b.rng))).size!==16||
 ![0,1].every(p=>cell.schedule.filter(b=>b.policyStratum===p).length===8))throw Error('unqualified regenerated source pair');
 let serial=revision;const nextRevision=()=>++serial;
 const root=await reselect({worlds,seat:cell.seat,provider,nominator,id:cell.id,sourceDigest:cell.sourceDigest,nextRevision});
 if(root.status!=='ready')return {id:cell.id,status:'abstain',reason:root.reason,root};
 const results=worlds.map((_,i)=>({world:i,cells:[]}));
 for(const block of cell.schedule){
  const policy=block.policyStratum===0?'actor':'independent';
  for(const [i,controller] of worlds.entries()){
   const p=await read(controller),opponent=1-cell.seat;
   if(!eq(p.views.map(fingerprint),root.rootFingerprints[i]))throw Error('root changed before opponent reply');
   const r=await checked(provider,p.views[opponent],{policy,revision:nextRevision(),prepareMs:p.elapsedMs,policySalt:salt(block.continuationSalt,0,opponent,policy)});
   for(const [j,command] of root.commands.entries()){
    const result=r.ok?await branch({controller,root,worldIndex:i,seat:cell.seat,action:command,reply:r.raw,block,provider,policy,nextRevision}):{complete:false,outcome:null,reason:'root opponent reply unavailable: '+r.reason};
    results[i].cells.push({block:block.block,policy,command,rootReply:r.ok?r.raw:null,result});
   }
  }
 }
 return {schema:'teacher-regeneration-7aa-public-pair-v1',nativePin:PIN,id:cell.id,split:cell.split,status:'complete-first-attempt',root,results,reduction:reduce(results,root.commands,cell.schedule)};
}
module.exports={qualification,safeView,fingerprint,checked,reselect,branch,reduce,runLabelCell};
