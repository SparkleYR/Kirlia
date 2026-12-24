'use strict';
// PORTABLE LOCAL-DEPENDENCY RE-DERIVATION: archived original harness remains exact.

// T1 decision/reply availability only. No focal root executed, no actual
// outcome or terminal label, even if all replies available.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const F=require('./retained-worlds-bundled.cjs'),N=require('./independent-nominations.cjs'),I=require('../meta_independent_next/independent.cjs'),{slate}=require('./slate.cjs'),{menu,ownRequest}=require('../meta_independent_next/raw-menu.cjs'),{normalize,reduce}=require('../../tools/recovery_projection.cjs'),A=require('../../tools/offline_arena.cjs'),{boardState}=require('../meta_ui_next/annotations.cjs'),S=require('../meta_ui_next/scripted.cjs'),p=require('./team-exports.json');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),sig=x=>sha(JSON.stringify(x));
const HARD_MS=3000,MAX_CHOOSE=480;
const ASHA='3bf59e6bbdc9ceb03c730b85e5a6b1afb0e25d63d38278876f28f65ab069d4e9';
function actor(){
 const file=path.resolve(process.env.KIRLIA_VISIBLE_ACTOR||'');
 if(!process.env.KIRLIA_VISIBLE_ACTOR||sha(fs.readFileSync(file))!==ASHA)throw Error('Exact externally qualified actor-visible-request required');
 return require(file);
}
function receipt(r){return {chosen:r.chosen??null,status:r.status,reason:r.reason,elapsedMs:r.elapsedMs,nativeCalls:r.nativeCalls??null,mapped:r.mapped??null,ranked:r.ranked??null,boostProofs:r.boostProofs||[]};}
function budget(owner,start){
 const proto=owner.sim.Battle.prototype,original=proto.choose;let nativeCalls=0;
 const remaining=()=>Math.max(0,HARD_MS-(performance.now()-start)),left=()=>MAX_CHOOSE-nativeCalls;
 const check=()=>{if(!remaining())throw Error('shared decision deadline exhausted');if(left()<1)throw Error('shared native ceiling exhausted');};
 proto.choose=function(...args){check();nativeCalls++;return original.apply(this,args);};
 return {remaining,left,check,get calls(){return nativeCalls;},end(){proto.choose=original;}};
}
function query(ACTOR,which,owner,b,i,teams,lines,rev,clock,nominate=false){
 clock.check();const begin=performance.now(),publicLines=lines(b),ownTeam=teams[i],request=ownRequest(b.sides[i].activeRequest,i),legal=menu(request),before=JSON.stringify(b.toJSON());
 const q={owner,b,i,ownTeam,publicLines,revision:rev,legal,deadlineMs:Math.max(.01,clock.remaining()),maxChoose:Math.max(1,clock.left())};
 const result=which==='actor'?ACTOR.rank(q):nominate?N.rank(q):I.rank(q);
 assert.equal(JSON.stringify(b.toJSON()),before,'policy mutates authoritative/native hypothetical root');
 if(!result.chosen||!legal.includes(result.chosen)||!clock.remaining())return {...result,status:'fallback',chosen:null,reason:!clock.remaining()?'shared deadline':result.reason,outerMs:performance.now()-begin};
 return {...result,outerMs:performance.now()-begin};
}
function testFrame(n,c,support,ACTOR){
 const g=p.groups.find(g=>g.id===c.id);assert.equal(g.split,'feasibility');const teams=g.teams.map(t=>t.variants[c.variant].team),b=F.battle(n.owner,teams,F.seedVector(c.seed));
 const {owner,lines}=n,retained=[],result={c,ok:true,rootSlate:null,source:null,replies:[],failure:null,phaseMs:{}};
 let clock=null,started=null;
 try{
  const intro=lines(b),orders=b.sides.map((s,i)=>S.preview(b,i,boardState(owner,intro,teams[i],i).pub));
  for(let i=0;i<2;i++)assert.ok(b.choose(b.sides[i].id,orders[i]));
  if(b.requestState!=='move'||b.turn!==1)throw Error('not initial ordinary request');
  started=performance.now();clock=budget(owner,started);
  const frame=F.declass(owner,lines,b,teams[c.seat],c.seat,orders[c.seat]),before=JSON.stringify(b.toJSON());
  const ar=query(ACTOR,'actor',owner,b,c.seat,teams,lines,1,clock),ir=query(ACTOR,'independent',owner,b,c.seat,teams,lines,1,clock,true);
  const norm=normalize(frame.publicLines),view=reduce(b.dex,norm.lines,c.seat,frame.ownRegistration),pub=A.board(frame.publicLines),ownSide=b.sides[c.seat];
  // Own calculated grounded/tenure are own native mechanics, never foes.
  const common=slate({dex:b.dex,seat:c.seat,ownRequest:frame.ownRequest,ownLegal:menu(frame.ownRequest),publicBoard:pub,field:{...view.field,tailwind:view.sides.own?.tailwind},ownEntry:ownSide.active.map(m=>m?.activeMoveActions),ownGrounded:ownSide.active.map(m=>m?.isGrounded()===true),actor:ar,independent:ir});
  result.rootSlate={...common,actor:receipt(ar),independent:receipt(ir),rankedMapped:ir.rankedMapped||[]};result.phaseMs.slate=performance.now()-started;
  if(!common.complete){result.failure=common.reason;return result;}
  const source=F.sourceWorlds(n,frame,support,started+HARD_MS,r=>retained.push(r),clock.check);
  result.source={...source,witnesses:source.witnesses.map(w=>({key:w.key,sourceKeys:w.sourceKeys,publicHash:w.publicHash,ownHash:w.ownHash}))};result.phaseMs.source=performance.now()-started-result.phaseMs.slate;
  if(source.nativeIdentities!==source.expected){result.failure='incomplete exact source identity support';return result;}
  // Stratified identity-first: one exact native witness per legal identity,
  // balanced both policies before second-world refinement. No adaptation to
  // computed choices, resulting policy strength or actual hidden identity.
  const ids=[...new Set(retained.map(w=>w.key))].sort(),by=new Map(ids.map(k=>[k,retained.filter(w=>w.key===k).sort((a,b)=>a.round-b.round)]));
  const offset=parseInt(sig(frame.publicLines).slice(0,8),16)%ids.length,order=ids.slice(offset).concat(ids.slice(0,offset));
  for(let rep=0;rep<2;rep++)for(const [j,key] of order.entries()){
   const w=by.get(key)[rep];if(!w)continue;
   const styles=(j+rep)%2?['independent','actor']:['actor','independent'];
   for(const policy of styles){
    if(!clock.remaining()||!clock.left()){result.failure='shared deadline/native ceiling before balanced reply coverage';return result;}
    const r=query(ACTOR,policy,owner,w.root,1-c.seat,w.teams,lines,1,clock);
    result.replies.push({key,rep,sourceRound:w.round,policy,...receipt(r),outerMs:r.outerMs,sourceKeys:w.witness.sourceKeys});
   }
  }
  assert.equal(JSON.stringify(b.toJSON()),before,'source reply study mutated actual root');
  return result;
 }catch(e){result.failure=e.message;return result;}
 finally{
  result.elapsedMs=started==null?null:performance.now()-started;
  result.nativeCalls=clock?.calls??0;
  if(clock)clock.end();for(const w of retained)w.root.destroy();b.destroy();
  const grouped=new Map();
  for(const r of result.replies)if(r.status==='computed')grouped.set([r.key,r.policy].join('/'),(grouped.get([r.key,r.policy].join('/'))||0)+1);
  result.completeFirstIdentityPolicy=[...grouped.values()].filter(n=>n>=1).length;
  result.completeSecondIdentityPolicy=[...grouped.values()].filter(n=>n>=2).length;
 }
}
function main(){
 const [op,dir]=process.argv.slice(2);if(op!=='run'||!dir)throw Error('run NEW_DIRECTORY');
 const n=F.native(),ACTOR=actor();ACTOR.qualify(n.owner);
 const support=F.supportModel(n.owner.sim.Dex.mod('champions'));
 fs.mkdirSync(dir,{recursive:false});
 fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({schema:'early-regret-t1-public-replies-v1',actorSha:ASHA,planned:F.planned,clockMs:HARD_MS,nativeChoose:MAX_CHOOSE,scope:'only common root nominations and hypothetical own-public reply selection; no root executed, terminal scores or outcome labels',files:Object.fromEntries(['reply-feasibility.cjs','retained-worlds.cjs','slate.cjs','independent-nominations.cjs','panel.json','team-exports.json'].map(f=>[f,sha(fs.readFileSync(path.join(__dirname,f)))]))}));
 for(const [j,c] of F.planned.entries()){
  const f=path.join(dir,String(j).padStart(3,'0')+'.json');fs.closeSync(fs.openSync(f+'.started','wx'));
  const r=testFrame(n,c,support,ACTOR);fs.writeFileSync(f,JSON.stringify(r)+'\n',{flag:'wx'});
  console.log(j,r.rootSlate?.choices?.length,r.source?.nativeIdentities,r.completeFirstIdentityPolicy,r.completeSecondIdentityPolicy,r.nativeCalls,Math.round(r.elapsedMs),r.failure||'');
 }
}
if(require.main===module)main();module.exports={testFrame};
