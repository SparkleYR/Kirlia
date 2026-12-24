'use strict';
// Pre-registered directed synthetic experiment. Actual native fixture worlds
// live only inside the research harness. Opponent and learner proposal calls
// use the qualified visible-request boundary; no outcome/hidden-state keys.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const P0=require('./directed_feasibility_protocol.json'),{performance}=require('node:perf_hooks');
const H=x=>crypto.createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
const fileSha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const ID=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const protocolSha=fileSha(require.resolve('./directed_feasibility_protocol.json'));
const args=process.argv.slice(2),ui=path.resolve(args[0]),ind=path.resolve(args[1]),priorBytes=fs.readFileSync(args[2]),outPath=path.resolve(args[3]),gateOnly=args[4]==='--gate';
const af=path.join(ui,'research/meta_actor_next/actor-visible-request.cjs'),rf=path.join(ui,'research/meta_ui_next/request-boundary/raw-menu.cjs'),ir=path.join(ind,'research/meta_independent_next/raw-menu.cjs'),ifile=path.join(ind,'research/meta_independent_next/independent.cjs');
const locked={actor:'3bf59e6bbdc9ceb03c730b85e5a6b1afb0e25d63d38278876f28f65ab069d4e9',grammar:'04cc3ac20adfb2c86ac203902383d01916b4ca5370641e1a2ae0b1d73b8f9bb3',independent:'b1ab1339d3934e83c21964fb9d244667f357e16005a46337d0fdef6aef1121ae'};
if(fileSha(af)!==locked.actor||fileSha(rf)!==locked.grammar||fileSha(ir)!==locked.grammar||fileSha(ifile)!==locked.independent||crypto.createHash('sha256').update(priorBytes).digest('hex')!==P0.priorSha256)throw Error('Qualified source/hash or prior mismatch');
const U=require(path.join(ui,'research/meta_ui_next/runtime.cjs')),Phase=require(path.join(ui,'research/meta_ui_next/request-boundary/phase.cjs')),actor=require(af),independent=require(ifile),owner=U.runtime(),dex=owner.sim.Dex.mod('champions'),prior=JSON.parse(priorBytes);
if(owner.runtime.revision!==P0.native)throw Error('Wrong native pin');
const ours=owner.team(require(path.join(ui,'src/python/kirlia/resources/md-practice.json')).paste);if(!ours.valid)throw Error(ours.problems.join(';'));
function fill(s){
 // Same deterministic 32/32/2 imputation rule as tournament_panel.fill, using
 // corrected native dex (not old runtime). Registration sheet fields untouched.
 const species=dex.species.get(s.species),nature=dex.natures.get(s.nature),counts={atk:0,spa:0};
 for(const m of s.moves){const mv=dex.moves.get(m);if(mv.category==='Physical')counts.atk++;if(mv.category==='Special')counts.spa++;}
 const attack=counts.atk===counts.spa?(species.baseStats.atk>=species.baseStats.spa?'atk':'spa'):(counts.atk>counts.spa?'atk':'spa');
 const main=nature.plus||attack,second=main==='spe'?attack:(nature.minus==='spe'||['def','spd'].includes(main)?'hp':'spe');
 const remainder=['hp','spd','def','spe','atk','spa'].find(v=>![main,second].includes(v));
 return {species:species.name,item:s.item,ability:s.ability,nature:nature.name,moves:s.moves,level:50,evs:{[main]:32,[second]:32,[remainder]:2}};
}
function makeWorld(ref,seed,seat){
 const opp=P0.syntheticOpponentSix.map((x,i)=>{const s=prior.species[x.family].sets[i===0?ref:x.index];const m=fill(s);if(i===0)m.evs={hp:2,spe:32,[ref===0?'spa':'atk']:32};return m;});
 const v=owner.team(opp);if(!v.valid)throw Error(v.problems.join(';'));
 const reg=seat?[v.team,ours.team]:[ours.team,v.team],b=new owner.sim.Battle({formatid:owner.format().id,seed:[619,seed,2111,(seed*1709)%65536],p1:{name:'A',team:structuredClone(reg[0])},p2:{name:'B',team:structuredClone(reg[1])},send(){}});
 try{
  const pair=[];pair[seat]='team '+P0.ownBring.slice(0,4);pair[1-seat]='team '+P0.opponentBring.slice(0,4);
  for(let i=0;i<2;i++){const q=Phase.submit(b,i,pair[i],U.publicLines);if(!q.accepted)throw Error('Preview rejected');}
  return {ref,b,reg};
 }catch(e){b.destroy();throw e;}
}
function snapshot(b,i,reg){
 const {request,legal}=Phase.options(b,i),pub=U.publicLines(b),registration=structuredClone(reg[i]);
 return {request,legal:[...legal].sort(),pub,registration,key:H({pub,registration,request,legal:[...legal].sort()})};
}
function mismatch(a,b){
 const k=['pub','registration','request','legal'].find(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]));
 if(!k)return null;
 if(k==='pub'||k==='legal'){const i=a[k].findIndex((v,i)=>v!==b[k][i]);return {field:k,index:i,reference:a[k][i]??null,candidate:b[k][i]??null,lengths:[a[k].length,b[k].length]};}
 return {field:k,reference:a[k],candidate:b[k]};
}
function rootCandidates(s,incumbent){
 const req=s.request,slot=(pos,id,loc,mega)=>{const moves=req.active[pos]?.moves||[],indices=moves.flatMap((m,i)=>m.id===id?[i+1]:[]);if(indices.length!==1)throw Error('Cannot uniquely map named visible move '+id);return 'move '+indices[0]+(loc===null?'':' '+loc)+(mega?' mega':'');};
 const candidates=[incumbent,
  slot(0,'protect',null,true)+', '+slot(1,'hypervoice',null,false),
  slot(0,'dracometeor',1,true)+', '+slot(1,'moonblast',1,false),
  slot(0,'tailwind',null,true)+', '+slot(1,'protect',null,false)
 ];
 if(candidates.some(c=>!s.legal.includes(c)))throw Error('Preregistered named joint move absent from exact raw visible menu');
 return [...new Set(candidates)];
}
// Frozen simple script examines own visible move IDs and raw command suffixes
// only; never actual opponent state or current proposed student action.
function script(s){
 function score(command){return command.split(', ').reduce((total,x,i)=>{
  const [k,n,...t]=x.split(' ');if(k==='pass')return total-8;if(k==='switch')return total-1;
  const req=s.request.active?.[i]?.moves?.[+n-1];if(!req)return total-100;
  const move=dex.moves.get(req.id),target=t.find(y=>/^-?[12]$/.test(y)),mega=t.some(y=>y.startsWith('mega'));
  const base=move.category==='Status'?0:(move.basePower||55)*(move.accuracy===true?1:(move.accuracy||100)/100);
  return total+base+(mega?8:0)+(target==='1'?1:0)-(target?.startsWith('-')?1000:0);
 },0);}
 return [...s.legal].sort((a,b)=>score(b)-score(a)||a.localeCompare(b))[0];
}
function budget(){
 const start=performance.now(),cpu=process.cpuUsage(),proto=owner.sim.Battle.prototype,original=proto.choose;
 let calls=0,stage='root-incumbent',firstMs=null;
 const used=()=>{const u=process.cpuUsage(cpu);return (u.user+u.system)/1000;};
 const remaining=()=>Math.min(3000-(performance.now()-start),2500-used());
 const check=()=>{if(calls>=480||remaining()<=0)throw Error(calls>=480?'global native-call cap':'global CPU/wall cap');};
 proto.choose=function(...a){check();calls++;return original.apply(this,a);};
 return {check,remaining,calls:()=>calls,setStage:x=>stage=x,first:()=>firstMs=performance.now()-start,summary:()=>({calls,cpuMs:used(),wallMs:performance.now()-start,firstMs,lastStage:stage}),close:()=>{proto.choose=original;}};
}
function measureBlock(worlds,seed,seat,initial){
 const meter=budget(),made=[],dedup=new Map(),result={seed,seat,rootHash:initial.key,rootActions:null,incumbent:null,t1Complete:false,t2Complete:false,studied:false,edgePhases:[],replyReceipts:[],observableChildren:0};
 let rootCount=0,t2Count=0,rootResponses=0;
 const opp=1-seat;
 function propose(b,i,reg,kind,s){
  meter.check();
  if(kind==='script')return script(s);
  const key=kind+'|'+s.key;
  if(dedup.has(key))return dedup.get(key);
  const r=independent.rank({owner,b,i,ownTeam:reg[i],publicLines:s.pub,revision:b.turn,legal:s.legal,deadlineMs:Math.max(1,Math.floor(meter.remaining())),maxChoose:Math.max(1,480-meter.calls())});
  result.replyReceipts.push({key,status:r.status,reason:r.reason,elapsedMs:r.elapsedMs,nativeCalls:r.nativeCalls});
  if(r.status!=='computed'||!r.chosen||!s.legal.includes(r.chosen))throw Error('Qualified independent reply unavailable: '+r.reason);
  meter.check();dedup.set(key,r.chosen);return r.chosen;
 }
 // Native selected submissions only, simultaneous choices frozen before
 // either submitted. If legitimate request update, NOT silently probe or
 // substitute; this scoped experiment cannot score an incomplete block.
 function apply(b,commands,reg){
  for(const [i,c] of commands.entries())if(c){meter.check();const r=Phase.submit(b,i,c,U.publicLines);if(!r.accepted)throw Error('Legitimate visible update would need separately completed reread');}
  meter.check();
  let n=0;
  // Forced phases resolved with visible deterministic menu only; no private
  // reverse-engineered target state. Both proposals resolved before submission.
  while(!b.ended&&b.sides.some(s=>s.requestState==='switch')){
   meter.check();if(++n>4)throw Error('unsupported repeated replacements');
   const pair=b.sides.map((s,i)=>s.requestState==='switch'?Phase.options(b,i).legal[0]:null);
   if(pair.some(x=>x===undefined))throw Error('replacement menu unavailable');
   for(const [i,c] of pair.entries())if(c){const r=Phase.submit(b,i,c,U.publicLines);if(!r.accepted)throw Error('replacement request changed');}
   result.edgePhases.push('forced-visible');
  }
 }
 try{
  const ref=worlds[0],a=actor.rank({owner,b:ref.b,i:seat,ownTeam:ref.reg[seat],publicLines:initial.pub,revision:1,legal:initial.legal,deadlineMs:Math.max(1,Math.floor(meter.remaining()))});
  if(a.status!=='computed'||!a.chosen||!initial.legal.includes(a.chosen))throw Error('Qualified incumbent unavailable: '+a.reason);
  result.incumbent=a.chosen;meter.first();meter.check();
  const roots=rootCandidates(initial,a.chosen);result.rootActions=roots;
  // Freeze all opposing responses BEFORE selecting any root. Each policy only
  // receives its OWN visible context for each possible world.
  meter.setStage('T1 frozen opposing responses');
  const replies=[];
  for(const w of worlds){const s=snapshot(w.b,opp,w.reg);for(const type of ['independent','script']){const pick=propose(w.b,opp,w.reg,type,s);replies.push({w,pick,type});rootResponses++;}}
  meter.setStage('T1 complete paired edges');
  const childGroups=new Map();
  function cloneVisible(parent){const b=owner.clone(parent);for(let i=0;i<2;i++)if(parent.sides[i].requestState)Phase.applyVisibleRequest(b,i,Phase.options(parent,i).request);return b;}
  for(const action of roots)for(const r of replies){
   meter.check();const b=cloneVisible(r.w.b);made.push(b);const pair=[];pair[seat]=action;pair[opp]=r.pick;
   apply(b,pair,r.w.reg);rootCount++;
   if(!b.ended&&b.sides.some(s=>s.requestState!=='move'))throw Error('unexpected post-T1 request phase');
   const view=b.ended?{key:H({terminal:U.publicLines(b),registration:r.w.reg[seat]}),legal:[],pub:U.publicLines(b)}:snapshot(b,seat,r.w.reg);
   const key=action+'|'+view.key;
   const g=childGroups.get(key)||{action,view,children:[]};if(JSON.stringify(g.view.legal)!==JSON.stringify(view.legal))throw Error('same public information key differs in raw request menu');
   g.children.push({b,reg:r.w.reg,ref:r.w.ref,sourceReply:r.type});childGroups.set(key,g);
  }
  result.t1Complete=rootCount===roots.length*worlds.length*2;result.observableChildren=childGroups.size;
  result.t1ObservationCounts=[...roots].map(a=>({root:a,worldReplyCells:roots.length?worlds.length*2:0,publicBranches:[...childGroups.values()].filter(g=>g.action===a).map(g=>({key:g.view.key,knownCells:g.children.length,sourceWorldCount:new Set(g.children.map(c=>c.ref)).size,terminal:g.children.every(c=>c.b.ended)}))}));
  meter.setStage('T2 paired contingency edges');
  // Uniform deterministic shuffle keyed only public observation and seed.
  // Identical observations get same candidate menu and shared action policy.
  // Full outcomes are not a validated leaf evaluator: transition coverage only.
  for(const g of childGroups.values()){
   if(g.children.every(c=>c.b.ended))continue;
   if(g.children.some(c=>c.b.ended))throw Error('public key mixed terminal and active');
   const choices=[...g.view.legal].sort((a,z)=>H(seed+'|'+g.view.key+'|'+a).localeCompare(H(seed+'|'+g.view.key+'|'+z))).slice(0,4);
   const frozen=[];
   for(const c of g.children){const s=snapshot(c.b,opp,c.reg);for(const type of ['independent','script'])frozen.push({c,type,pick:propose(c.b,opp,c.reg,type,s)});}
   for(const action of choices)for(const q of frozen){meter.check();const b=cloneVisible(q.c.b);made.push(b);const pair=[];pair[seat]=action;pair[opp]=q.pick;apply(b,pair,q.c.reg);t2Count++;}
  }
  result.t2Complete=true;result.studied=!!result.t1Complete;result.strategyFusionGap=null;result.reason='Complete structural feasibility only; no independently qualified leaf value, so no Pokemon value or victory estimate';
 }catch(e){result.reason=e.message;result.abstained=true;result.strategyFusionGap=null;}
 finally{result.t1Edges=rootCount;result.t2Edges=t2Count;result.rootResponses=rootResponses;result.cost=meter.summary();meter.close();for(const m of made)m.destroy();}
 return result;
}
function main(){
 const result={schema:'directed-info-reveal-first-attempt-v1',protocolSha,locked,native:P0.native,gateOnly,blocks:[],gatePassed:true};
 for(const seed of P0.seeds)for(const seat of P0.seatMirror){
  const worlds=P0.syntheticOpponentSix[0].indexAlternatives.map(ref=>makeWorld(ref,seed,seat));
  try{
   const views=worlds.map(w=>snapshot(w.b,seat,w.reg)),diff=views.slice(1).map(v=>mismatch(views[0],v));
   const row={seed,seat,worlds:worlds.map(w=>w.ref),hashes:views.map(s=>s.key),firstDifferences:diff};
   result.blocks.push(row);
   if(diff.some(Boolean)){result.gatePassed=false;row.status='equivalence failed';}
   else row.status='equivalent';
  }finally{for(const w of worlds)w.b.destroy();}
 }
 if(result.gatePassed&&!gateOnly){
  for(const row of result.blocks){
   const worlds=P0.syntheticOpponentSix[0].indexAlternatives.map(ref=>makeWorld(ref,row.seed,row.seat));
   try{const s=snapshot(worlds[0].b,row.seat,worlds[0].reg);if(s.key!==row.hashes[0])throw Error('First public gate not reproducible');row.study=measureBlock(worlds,row.seed,row.seat,s);}
   finally{for(const w of worlds)w.b.destroy();}
  }
 }
 fs.writeFileSync(outPath,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({gatePassed:result.gatePassed,blocks:result.blocks.length,completed:result.blocks.filter(x=>x.study?.studied).length,stops:result.blocks.filter(x=>x.study&&!x.study.studied).map(x=>({seed:x.seed,seat:x.seat,reason:x.study.reason,cost:x.study.cost}))}));
}
main();
