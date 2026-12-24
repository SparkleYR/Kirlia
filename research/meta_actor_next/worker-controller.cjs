'use strict';
// Candidate-only async decision service for one owned native match. Valid
// scripted fallback already exists before the worker is dispatched. Expired,
// superseded or wrong-version replies can never become a selected action.
const {Worker}=require('node:worker_threads'),path=require('node:path'),{PIN,publicLines:extractPublic}=require('../meta_ui_next/runtime.cjs'),{buildSample,menuPub}=require('../../tools/recovery_projection.cjs'),{menuMap,key}=require('../../tools/recovery_actions.cjs'),{plan,projectionMatches,remapRow}=require('../../tools/recovery_slot_remap.cjs');
const {menu:rawMenu,ownRequest}=require('../meta_ui_next/request-boundary/raw-menu.cjs');
const clock=()=>performance.now();
class Controller{
 constructor({worker=()=>new Worker(path.join(__dirname,'actor-worker.cjs'),{workerData:{kind:'kirlia-7aa-offline-actor'}}),now=clock}={}){
  this.create=worker;this.now=now;this.worker=null;this.job=null;this.retiring=null;this.closed=false;this.serial=0;
 }
 cancel(reason='superseded'){
  const q=this.job;if(q){q.finish(null,reason);this.retire();}
 }
 retire(){
  const w=this.worker;if(!w)return;this.worker=null;
  // Keep deadline delivery independent of thread cleanup. Do not flood a
  // small machine with more workers while one is retiring.
  this.retiring=Promise.resolve().then(()=>w.terminate()).catch(()=>{}).finally(()=>{this.retiring=null;});
 }
 ensure(){
  if(this.worker)return this.worker;
  const w=this.create();this.worker=w;
  w.on('message',m=>{const q=this.job;if(this.worker!==w||!q||m?.revision!==q.revision)return;q.finish(m,'worker-result');});
  w.on('error',e=>{if(this.worker!==w)return;this.job?.finish(null,'worker-failure: '+e.message);this.retire();});
  w.on('exit',()=>{if(this.worker!==w)return;this.worker=null;this.job?.finish(null,'worker-exit');});
  return w;
 }
 choose({owner,b,i,ownTeam,publicLines,legal,fallback,budgetMs=3000}){
  if(this.closed)throw Error('Closed corrected actor controller');
  if(owner.runtime.revision!==PIN||!(b instanceof owner.sim.Battle)||![0,1].includes(i)||!Array.isArray(ownTeam)||ownTeam.length!==6||!Array.isArray(publicLines)||publicLines.some(x=>typeof x!=='string'||/^\|(?:split|request|choice|sideupdate)\|/.test(x))||!Array.isArray(legal)||!legal.includes(fallback)||!Number.isSafeInteger(budgetMs)||budgetMs<50||budgetMs>3000)throw Error('Invalid owned corrected actor contract');
  if(JSON.stringify(extractPublic(b))!==JSON.stringify(publicLines))throw Error('Stale or non-native public prefix rejected');
  const offered=rawMenu(ownRequest(b.sides[i].activeRequest,i));
  if(JSON.stringify([...legal].sort())!==JSON.stringify(offered))throw Error('Actor requires exact own-request raw menu; authoritative oracle masks rejected');
  this.cancel();const revision=++this.serial,start=this.now(),deadlineAt=start+budgetMs,side=b.sides[i];
  const result=(choice,reason,extra={})=>({revision,choice:choice||fallback,status:choice?'computed':'fallback',reason,elapsedMs:this.now()-start,...extra});
  if(this.retiring)return Promise.resolve(result(null,'previous worker retirement'));
  let sample,pub,unsupported,menu,repair;
  try{
   ({sample,pub,unsupported}=buildSample({b,i,ownTeam,revision,lines:publicLines}));
   if(!sample||unsupported)return Promise.resolve(result(null,'unsupported public reconstruction: '+(unsupported||'unknown')));
   menu=menuMap(side,legal,menuPub(side,pub));repair=plan(side,legal,pub);
  }catch(e){return Promise.resolve(result(null,'public preparation failure: '+e.message));}
  if(this.now()>=deadlineAt)return Promise.resolve(result(null,'preparation deadline'));
  const request={revision,nativeRevision:PIN,seat:i,ownTeam:structuredClone(ownTeam),publicLines:[...publicLines],sample:{scenario:sample.scenario,ledger:sample.ledger},deadlineAt};
  return new Promise(resolve=>{
   const q={revision,timer:null,done:false,finish:(m,reason)=>{
    if(q.done||this.job!==q)return;q.done=true;clearTimeout(q.timer);this.job=null;
    let selected=null,mapped=0,expired=this.now()>=deadlineAt;
    if(!expired&&m?.ok&&m.nativeRevision===PIN&&Array.isArray(m.slate)&&m.slate.length<=12){
     const used=new Set(),req={scenarios:[sample.scenario],ledger:sample.ledger};
     try{for(const a of m.slate){
      if(!Array.isArray(a)||!a.length)continue;let cmd=menu.get(key(a));if(!cmd&&repair&&projectionMatches(req,repair))cmd=remapRow(a,repair,req)?.choice||null;
      if(cmd&&legal.includes(cmd)&&!used.has(cmd)){used.add(cmd);mapped++;selected??=cmd;}
     }}catch{selected=null;}
    }
    expired=this.now()>=deadlineAt;
    if(expired)selected=null;
    const why=expired?'deadline':selected?'frozen actor public projection':m?.reason||reason;
    resolve(result(selected,why,{mapped,boostProofs:Array.isArray(m?.boostProofs)?m.boostProofs:[],workerMs:m?.elapsedMs??null}));
    if(expired||reason==='watchdog')this.retire();
   }};
   this.job=q;q.timer=setTimeout(()=>q.finish(null,'watchdog'),Math.max(0,deadlineAt-this.now()));
   try{this.ensure().postMessage(request);}catch(e){q.finish(null,'worker dispatch failure: '+e.message);this.retire();}
  });
 }
 async close(){this.closed=true;this.cancel('closed');this.retire();await this.retiring;}
}
module.exports={Controller};
