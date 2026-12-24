'use strict';
// Separate matched-JS offline cost sizing only. No training, no heldout or
// practical inference improvement claim. All outcome executions require frozen
// public slate/world/replies/paired roll-seed manifest and complete 3-row block.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const F=require('../meta_regret_early/retained-worlds.cjs'),N=require('../meta_regret_early/independent-nominations.cjs'),I=require('../meta_independent_next/independent.cjs'),{slate}=require('../meta_regret_early/slate.cjs'),{ownRequest,menu}=require('../meta_independent_next/raw-menu.cjs'),{normalize,reduce}=require('../../tools/recovery_projection.cjs'),A=require('../../tools/offline_arena.cjs'),{boardState,policyBoard}=require('../meta_ui_next/annotations.cjs'),S=require('../meta_ui_next/scripted.cjs'),P=require('../meta_regret_early/team-exports.json');
const PIN='7aa073fb2e466ad984fa24619312f87e42543a46',ACTOR_SHA='3bf59e6bbdc9ceb03c730b85e5a6b1afb0e25d63d38278876f28f65ab069d4e9',PHASE_SHA='8d6b96dde89b356fddb471034e42cc25a4ef000f396ed15f0f3aa83dd6ff8f37';
const DECISION=3000,BLOCK=60000,CALLS=15000,sha=x=>crypto.createHash('sha256').update(x).digest('hex'),hash=x=>sha(JSON.stringify(x));
const CONTEXTS=[
 {id:'fit-cost-1',group:'3f0c28-1',variants:[0,1],focus:0,seed:[4399,22151,601,43891],rolls:[[113,17131,743,41311],[119,18133,751,42313]]},
 {id:'fit-cost-2',group:'4d5c33-2',variants:[1,0],focus:1,seed:[5399,26113,607,49031],rolls:[[127,19139,757,43321],[131,20143,761,44323]]}
];
function providers(){
 const file=path.resolve(process.env.KIRLIA_VISIBLE_ACTOR||'');assert.equal(sha(fs.readFileSync(file)),ACTOR_SHA);
 const phaseFile=path.resolve(path.dirname(file),'../meta_ui_next/request-boundary/phase.cjs');assert.equal(sha(fs.readFileSync(phaseFile)),PHASE_SHA);
 return {actor:require(file),phase:require(phaseFile)};
}
function rootRank(n,provider,b,seat,teams,which,remaining,nominating=false){
 const publicLines=n.lines(b),legal=menu(ownRequest(b.sides[seat].activeRequest,seat)),q={owner:n.owner,b,i:seat,ownTeam:teams[seat],publicLines,revision:1,legal,deadlineMs:Math.max(.01,remaining),maxChoose:480};
 return which==='actor'?provider.actor.rank(q):nominating?N.rank(q):I.rank(q);
}
function simple(n,b,seat,own,legal){const {pub,swallowed}=boardState(n.owner,n.lines(b),own,seat);return S.choose(b,seat,legal,policyBoard(pub,swallowed));}
function summary(r){return {chosen:r?.chosen??null,status:r?.status??'fallback',reason:r?.reason??null,elapsedMs:r?.elapsedMs??null};}
function prepContext(n,provider,support,c){
 const g=P.groups.find(g=>g.id===c.group);assert.equal(g.split,'feasibility');
 const teams=g.teams.map((t,i)=>t.variants[c.variants[i]].team),b=F.battle(n.owner,teams,c.seed),retained=[];
 try{
  const intro=n.lines(b),orders=b.sides.map((s,i)=>S.preview(b,i,boardState(n.owner,intro,teams[i],i).pub));
  for(let i=0;i<2;i++)assert.ok(b.choose(b.sides[i].id,orders[i]));
  const publicPrefix=n.lines(b),ownKnown=F.phenotype(n.owner.sim.Dex.mod('champions'),publicPrefix,'p'+(c.focus+1),teams[c.focus]),knownTeams=teams.slice();knownTeams[c.focus]=ownKnown;
  const frame=F.declass(n.owner,n.lines,b,ownKnown,c.focus,orders[c.focus]),began=performance.now();
  const actor=rootRank(n,provider,b,c.focus,knownTeams,'actor',DECISION),ind=rootRank(n,provider,b,c.focus,knownTeams,'independent',DECISION-(performance.now()-began),true);
  const norm=normalize(frame.publicLines),view=reduce(b.dex,norm.lines,c.focus,frame.ownRegistration),pub=A.board(frame.publicLines),ownSide=b.sides[c.focus];
  const common=slate({dex:b.dex,seat:c.focus,ownRequest:frame.ownRequest,ownLegal:menu(frame.ownRequest),publicBoard:pub,field:{...view.field,tailwind:view.sides.own?.tailwind},ownEntry:ownSide.active.map(m=>m?.activeMoveActions),ownGrounded:ownSide.active.map(m=>m?.isGrounded()===true),actor,independent:ind});
  const base={context:c,common:{...common,actor:summary(actor),independent:summary(ind)},slateMs:performance.now()-began};
  if(!common.complete||common.choices.length!==3||base.slateMs>DECISION)return {...base,available:false,reason:'exact complete three-command public root slate unavailable'};
  const source=F.sourceWorlds(n,frame,support,performance.now()+DECISION,r=>retained.push(r));
  if(source.nativeIdentities!==source.expected||!retained.length)return {...base,available:false,reason:'all legal identities require exact witnesses before canonical selection',source:{expected:source.expected,native:source.nativeIdentities,unsupported:source.unsupported}};
  const w=retained.slice().sort((a,z)=>a.key.localeCompare(z.key)||a.round-z.round)[0],focus=c.focus,root=w.root,rootPub=n.lines(root),menus=root.sides.map((s,i)=>menu(ownRequest(s.activeRequest,i)));
  assert.deepEqual(rootPub,frame.publicLines);assert.deepEqual(ownRequest(root.sides[focus].activeRequest,focus),frame.ownRequest);
  assert.ok(common.choices.every(a=>menus[focus].includes(a.command)));
  // Focal root policy parity on fully public-equivalent source-root state, no
  // actual hidden set or future outcome chooses the slate.
  const ap=rootRank(n,provider,root,focus,w.teams,'actor',DECISION),ip=rootRank(n,provider,root,focus,w.teams,'independent',DECISION,true);
  if(ap.chosen!==actor.chosen||ip.chosen!==ind.chosen||ap.status!==actor.status||JSON.stringify(ip.rankedMapped)!==JSON.stringify(ind.rankedMapped))return {...base,available:false,reason:'public-equivalent focal root provider choice disagreement'};
  const replies={};for(const policy of ['actor','independent']){
   const begin=performance.now(),f=simple(n,root,1-focus,w.teams[1-focus],menus[1-focus]),r=rootRank(n,provider,root,1-focus,w.teams,policy,DECISION-(performance.now()-begin));
   const command=r.chosen&&performance.now()-begin<DECISION&&menus[1-focus].includes(r.chosen)?r.chosen:f;
   assert.ok(menus[1-focus].includes(command));replies[policy]={command,result:summary(r),fallback:command!==r.chosen};
  }
  return {...base,available:true,publicPrefix:rootPub,source:{identity:w.key,round:w.round,keys:w.witness.sourceKeys,worlds:source.nativeWorlds,legalIdentities:source.expected,sourceNativeIdentities:source.nativeIdentities,teams:w.teams,orders:focus?[w.witness.order,orders[focus]]:[orders[focus],w.witness.order],setupSeed:w.witness.setupSeed,publicHash:hash(rootPub),ownHashes:root.sides.map((s,i)=>hash(ownRequest(s.activeRequest,i)))},replies};
 }finally{for(const w of retained)w.root.destroy();b.destroy();}
}
function prepare(n,provider,out){
 const support=F.supportModel(n.owner.sim.Dex.mod('champions')),rows=CONTEXTS.map(c=>{try{return prepContext(n,provider,support,c);}catch(e){return {context:c,available:false,reason:e.message};}});
 const lock={schema:'md-matched-js-offline-cost-pilot-v1',native:PIN,actorSha:ACTOR_SHA,phaseSha:PHASE_SHA,scriptSha:sha(fs.readFileSync(path.join(__dirname,'../meta_ui_next/scripted.cjs'))),programSha:sha(fs.readFileSync(__filename)),decisionMs:DECISION,blockMs:BLOCK,blockNativeChoose:CALLS,scope:'one canonical represented identity each of two fresh fit-only synthetic contexts, paired candidate terminal cost, no teacher promotion or held outcomes',rows};
 fs.writeFileSync(out,JSON.stringify(lock,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({manifestSha:sha(fs.readFileSync(out)),contexts:rows.map(r=>({id:r.context.id,available:r.available,reason:r.reason,commands:r.common?.choices,identity:r.source?.identity,replies:r.replies}))},null,2));
}
function stable(x){return Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>[k,stable(x[k])])):x;}
function infoKey(policy,frame){return JSON.stringify(stable({policy,version:policy==='actor'?ACTOR_SHA:policy==='independent'?'b1ab1339d3934e83c21964fb9d244667f357e16005a46337d0fdef6aef1121ae':'fixed-corrected-script',native:PIN,...frame}));}
function blockBudget(owner){
 const start=performance.now(),proto=owner.sim.Battle.prototype,orig=proto.choose;let calls=0;
 const remaining=()=>Math.max(0,BLOCK-(performance.now()-start)),check=()=>{if(remaining()<=0)throw Error('offline block clock exhausted');if(calls>=CALLS)throw Error('offline block native choose cap exhausted');};
 proto.choose=function(...args){check();calls++;return orig.apply(this,args);};
 return {remaining,check,get calls(){return calls;},elapsed:()=>performance.now()-start,close(){proto.choose=orig;}};
}
function recreate(n,row,roll,budget){
 budget.check();const {teams,orders,setupSeed,publicHash,ownHashes}=row.source,b=F.battle(n.owner,teams,setupSeed);
 try{for(let i=0;i<2;i++)assert.ok(b.choose(b.sides[i].id,orders[i]));assert.equal(hash(n.lines(b)),publicHash);assert.deepEqual(b.sides.map((s,i)=>hash(ownRequest(s.activeRequest,i))),ownHashes);
 // Explicit independent hypothetical roll seed, never actual evaluator seed.
 b.prng=new n.owner.sim.PRNG(roll);assert.equal(hash(n.lines(b)),publicHash);
 budget.check();return b;}catch(e){b.destroy();throw e;}
}
function runOne(n,provider,row,ref,roll,candidate,budget,cache,stats){
 let b=recreate(n,row,roll,budget);const focus=row.context.focus,teams=row.source.teams,tape=[],histories=[[],[]],root=[null,null],decisions=[];
 root[focus]=candidate.command;root[1-focus]=row.replies[ref].command;
 function noted(i,request,command,prefix,turn){histories[i].push({turn,publicPrefix:prefix,ownRequest:structuredClone(request),acceptedCommand:command});}
 try{
  const p=n.lines(b),initial=b.sides.map((s,i)=>provider.phase.options(b,i));
  const rootAttempts=[];for(let i=0;i<2;i++){
   if(!initial[i].legal.includes(root[i]))throw Error('fixed root command outside visible menu');
   const rec=provider.phase.submit(b,i,root[i],n.lines);rootAttempts.push(rec);
   if(!rec.accepted)throw Error('fixed root command unavailable: discard whole paired block');
   noted(i,initial[i].request,root[i],p,1);
  }
  tape.push({phase:['move','move'],attempts:rootAttempts});let turnPhases=1;
  while(!b.ended&&b.turn<100&&turnPhases<180){
   budget.check();const publicLines=n.lines(b),phase=b.sides.map(s=>s.requestState||''),starts=[null,null],cmd=[null,null],attempts=[];
   function propose(i){
    if(starts[i]==null)starts[i]=performance.now();
    const {request,legal}=provider.phase.options(b,i);
    const policy=phase[i]==='move'?(i===focus?'actor':ref):'scripted';
    const frame={seat:i,turn:b.turn,publicPrefix:publicLines,ownRegistration:teams[i],ownRequest:request,history:histories[i]};
    const key=infoKey(policy,frame),existing=cache.get(key),fallback=simple(n,b,i,teams[i],legal),remaining=Math.min(DECISION-(performance.now()-starts[i]),budget.remaining());
    const unresolved=publicLines.some(l=>/\|typechange\||\|typeadd\||\[partiallytrapped\]|\|move: Fire Spin\|/.test(l));
    if(policy!=='scripted')stats.policyRequests++;else stats.scriptedRequests++;
    if(existing){
     assert.ok(legal.includes(existing.command));stats.infoCacheHits++;existing.uses++;
     // Same full observed information key MUST carry one action. A qualified
     // recheck may verify that completed direct policy still agrees, but may
     // NEVER choose a different branch-local continuation.
     if(policy==='scripted'||unresolved){if(fallback!==existing.command)throw Error('public-identical fixed fallback disagrees');}
     else if(remaining>0){
      stats.reuseRechecks++;
      const q={owner:n.owner,b,i,ownTeam:teams[i],publicLines,revision:turnPhases,legal,deadlineMs:remaining,maxChoose:Math.min(480,CALLS-budget.calls)};
      const v=policy==='actor'?provider.actor.rank(q):I.rank(q);
      if(v.chosen&&legal.includes(v.chosen)&&performance.now()-starts[i]<DECISION&&budget.remaining()>0){if(v.chosen!==existing.command){stats.reuseDisagreements++;throw Error('complete public-identical reference choice disagreement');}}
      else stats.reuseUnavailable++;
     }
     decisions.push({turn:b.turn,seat:i,policy,keyHash:sha(key),raw:existing.command,cacheHit:true,computed:existing.computed});
     return {command:existing.command,request,cacheHit:true,policy,reason:'same full own-public observation history'};
    }
    let command=fallback,reason='fixed scripted replacement',computed=false;
    if(policy!=='scripted'){
     if(remaining<=0)reason='original decision clock exhausted';
     else if(unresolved)reason='explicit unresolved public dynamic-effect script fallback';
     else{
      const q={owner:n.owner,b,i,ownTeam:teams[i],publicLines,revision:turnPhases,legal,deadlineMs:remaining,maxChoose:Math.min(480,CALLS-budget.calls)};
      const r=policy==='actor'?provider.actor.rank(q):I.rank(q);
      if(r.chosen&&legal.includes(r.chosen)&&performance.now()-starts[i]<DECISION&&budget.remaining()>0){command=r.chosen;reason=r.reason;computed=true;}
      else reason=r.reason||'reference decision deadline/fallback';
     }
     stats.decisions++;if(computed)stats.computed++;else stats.fallbacks[reason]=(stats.fallbacks[reason]||0)+1;
    }
    budget.check();assert.ok(legal.includes(command));cache.set(key,{command,computed,uses:1,policy});decisions.push({turn:b.turn,seat:i,policy,keyHash:sha(key),raw:command,cacheHit:false,computed,reason});
    return {command,request,policy,reason};
   }
   for(let i=0;i<2;i++)if(phase[i])cmd[i]=propose(i);
   for(let i=0;i<2;i++)if(phase[i]){
    let a=cmd[i],retry=0;
    for(;;){budget.check();const rec=provider.phase.submit(b,i,a.command,n.lines);attempts.push(rec);
     if(rec.accepted){noted(i,a.request,a.command,publicLines,Number(publicLines.filter(l=>/^\|turn\|/.test(l)).at(-1)?.split('|')[2]||b.turn));break;}
     if(++retry>1)throw Error('continuation repeated unavailable raw command');
     stats.retries++;a=propose(i);
    }
   }
   tape.push({phase,attempts});turnPhases++;
  }
  budget.check();if(!b.ended)throw Error('conditional terminal branch censored');
  const winner=b.winner||'draw',publicHash=hash(n.lines(b)),value=winner==='draw'?.5:winner===(focus===0?'A':'B')?1:0,turns=b.turn;
  // Independent replay of the full actual attempt tape; accounted in the
  // same shared offline block clock/native submission cap.
  const replay=recreate(n,row,roll,budget);try{
   for(const x of tape){assert.deepEqual(replay.sides.map(s=>s.requestState||''),x.phase);
    for(const a of x.attempts)assert.deepEqual(provider.phase.submit(replay,a.seat,a.command,n.lines),a);
   }
   assert.ok(replay.ended);assert.equal(hash(n.lines(replay)),publicHash);assert.equal(replay.winner||'draw',winner);budget.check();
  }finally{replay.destroy();}
  return {candidate,turns,value,winner,publicHash,tape,decisions};
 }finally{b.destroy();}
}
function execute(n,provider,manifest,expectedSha,outDir){
 const raw=fs.readFileSync(manifest);assert.equal(sha(raw),expectedSha);const p=JSON.parse(raw);
 assert.equal(p.programSha,sha(fs.readFileSync(__filename)));assert.equal(p.actorSha,ACTOR_SHA);assert.equal(p.native,PIN);assert.deepEqual(p.rows.map(x=>x.context),CONTEXTS);
 fs.mkdirSync(outDir,{recursive:false});fs.writeFileSync(path.join(outDir,'manifest.json'),raw,{flag:'wx'});
 const plan=p.rows.flatMap(row=>['actor','independent'].flatMap(ref=>row.context.rolls.map((roll,k)=>({row,ref,roll,k}))));
 for(const [j,{row,ref,roll,k}] of plan.entries()){
  const f=path.join(outDir,String(j).padStart(2,'0')+'.json');fs.closeSync(fs.openSync(f+'.started','wx'));let result={id:row.context.id,ref,roll,k,complete:false,branches:null};
  if(!row.available){result.reason=row.reason;fs.writeFileSync(f,JSON.stringify(result)+'\n',{flag:'wx'});console.log(j,'unavailable',row.reason);continue;}
  const budget=blockBudget(n.owner),cache=new Map(),stats={policyRequests:0,scriptedRequests:0,decisions:0,computed:0,fallbacks:{},retries:0,infoCacheHits:0,reuseRechecks:0,reuseUnavailable:0,reuseDisagreements:0},values=[];
  try{
   for(const candidate of row.common.choices){values.push(runOne(n,provider,row,ref,roll,candidate,budget,cache,stats));}
   budget.check();assert.equal(values.length,3);result={...result,complete:true,branches:values,infoKeys:[...cache.entries()].map(([key,v])=>({keyHash:sha(key),...v}))};
  }catch(e){result.reason=e.message;result.completedCandidateCount=values.length;/* no partial outcome values published */}
  finally{result.elapsedMs=budget.elapsed();result.nativeChoose=budget.calls;result.stats=stats;budget.close();}
  fs.writeFileSync(f,JSON.stringify(result)+'\n',{flag:'wx'});console.log(j,result.complete?'all3 complete':result.reason,Math.round(result.elapsedMs),result.nativeChoose);
 }
}
function main(){const [op,...args]=process.argv.slice(2),n=F.native(),provider=providers();provider.actor.qualify(n.owner);if(op==='prepare')prepare(n,provider,args[0]);else if(op==='run')execute(n,provider,args[0],args[1],args[2]);else throw Error('prepare NEW_MANIFEST | run frozenManifest expectedSHA NEW_DIR');}
if(require.main===module)main();
