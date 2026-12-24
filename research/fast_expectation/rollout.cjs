'use strict';
const {owner,sim,rankPairs,dex}=require('../../tools/strategy_eval.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {nativeLegal}=require('../../tools/practice_progress_policy.cjs');
const {privateWorldBoard,menuMap,key,actions}=require('../../tools/recovery_actions.cjs');
const {ruleCmd}=require('../../tools/offline_arena.cjs');
const {performance}=require('node:perf_hooks');
const S=require('../public_expectation/worlds.cjs');
const {fastNext}=require('../native_rank_prefix/next.cjs');
const guards=new Set(['protect','detect','wideguard','quickguard','spikyshield','silktrap','banefulbunker','burningbulwark','endure']);
function next(b,i,style,check){return fastNext(b,i,style,check);}
function replies(b,check){
 const l=nativeLegal(b,1),s=b.p2,rank=style=>rankPairs(b,s,style).map(r=>r.choice).filter(c=>l.includes(c));
 const ag=rank('aggressive'),def=rank('defensive'),a=ag[0]||l[0];
 const tag=c=>(actions(s,c,privateWorldBoard(b))||[]).some(x=>x.kind==='switch'||guards.has(x.move));
 // Keep a deliberately different protective/positioning root response if
 // native legal. Uniformly reusing one top reply across styles is not robust.
 const d=def.find(c=>c!==a&&tag(c))||def.find(c=>c!==a)||l.find(c=>c!==a)||a;check();
 return [a,d];
}
function play(b,cmd,check){
 const pending=b.sides.map(s=>!!s.requestState);
 for(const [i,c] of cmd.entries()){check();if(pending[i]&&(!c||!b.choose(b.sides[i].id,c)))throw Error('native rejected synthetic continuation');}
}
function run(b,own,foe,w,j,check){
 const x=owner.clone(b);let moves=1,phase=1;
 try{
  x.prng=new sim.PRNG([9389+w*31,16127+j*91,20011+w*177,27803+j*37]);
  play(x,[own,foe],check);
  while(!x.ended&&phase<28){
   if(x.sides.some(s=>s.requestState==='move')){if(moves>=8)break;moves++;}
   play(x,x.sides.map((_,i)=>next(x,i,i?(j?'defensive':'aggressive'):'heuristic',check)),check);phase++;
  }
  return {outcome:x.ended?(x.winner===x.p1.name?1:x.winner===x.p2.name?-1:0):null,moves,phase};
 }finally{x.destroy();}
}
function features(cells,n){
 if(cells.length!==4)return [];
 const calc=(a,b)=>({mid:((a??0)-(b??0))/2,lower:((a??-1)-(b??1))/2,upper:((a??1)-(b??-1))/2,resolved:a!==null&&b!==null});
 return Array.from({length:n-1},(_,j)=>{
  const rows=cells.map(c=>({...calc(c.values[j+1],c.values[0]),world:c.world,style:c.style}));
  const avg=(x,k)=>x.reduce((s,v)=>s+v[k],0)/x.length;
  return {mean:avg(rows,'mid'),low:avg(rows,'lower'),high:avg(rows,'upper'),resolved:rows.filter(r=>r.resolved).length,
   style:[0,1].map(j=>avg(rows.filter(r=>r.style===j),'mid')),styleLower:[0,1].map(j=>avg(rows.filter(r=>r.style===j),'lower')),
   world:[0,1].map(j=>avg(rows.filter(r=>r.world===j),'mid'))};
 });
}
function runPolicy(req,arm,emit=()=>{},opt={}){
 if(arm!=='public-expected-terminal'||req.candidates?.length<2||req.candidates.length>3)throw Error('Invalid expected terminal request');
 const begin=performance.now(),stop=begin+Math.max(0,Math.min(opt.remainingMsAtDispatch??3000,opt.softMs??2800)-45),cap=opt.maxChoose,roots=[];
 if(!Number.isInteger(cap)||cap<1)throw Error('Invalid expected terminal native cap');
 const end=Error('soft clock'),limit=Error('native ceiling');let n=0,cells=[],rolls=0,stage='sampling';
 const check=()=>{if(performance.now()>=stop)throw end;};
 const proto=sim.Battle.prototype,orig=proto.choose;
 proto.choose=function(...a){check();if(n>=cap)throw limit;n++;opt.onNode?.();return orig.apply(this,a);};
 try{
  const hyp=S.create({dex,ctx:req.ctx,sample:req.sample,deadline:stop});
  if(!hyp.scenarios)return {complete:false,nodes:n,reason:hyp.reason};
  stage='hydration';
  for(const [i,s] of hyp.scenarios.entries()){
   check();const b=createPosition(owner,s,hyp.ledger,i);roots.push(b);
   const map=menuMap(b.p1,owner.legal(b,0),privateWorldBoard(b));
   if(req.candidates.some(a=>!map.get(key(a))))return {complete:false,nodes:n,reason:'unsupported common native candidate'};
  }
  stage='rollout';const maps=roots.map(b=>menuMap(b.p1,owner.legal(b,0),privateWorldBoard(b))),cols=roots.map(b=>replies(b,check));
  for(const style of [0,1])for(const [world,b] of roots.entries()){
   check();const values=[],phases=[];for(const a of req.candidates){
    const v=run(b,maps[world].get(key(a)),cols[world][style],world,style,check);rolls++;values.push(v.outcome);phases.push(v.phase);
   }
   cells.push({world,style,values,phases,reply:cols[world][style]});
  }
  check();
  const seen=new Set(Object.keys(hyp.ledger.pokemon.opponent).map(k=>dex.toID(dex.species.get(k).baseSpecies)));
  const unseen=req.sample.opponent_preview.filter(k=>!seen.has(dex.toID(dex.species.get(k).baseSpecies))),total=S.combo(unseen,4-seen.size).length;
  const covered=new Set(hyp.sources.map(x=>[...x.syntheticReserve].sort().join('/'))).size;
  const identity={legalCombinations:total,represented:covered,unknownIdentityTail:total?Math.max(0,1-covered/total):1};
  const z={stage:'public-expected-feature',nodes:n,complete:true,reason:'all matched public scenario cells',actions:[{slate:[req.anchor]}],
   outcomeFeature:{feature:features(cells,req.candidates.length),cells,rolls,sources:hyp.sources,identity}};
  // This stage returns *only the incumbent*, never a challenger.
  emit(z);return z;
 }catch(e){
  if(e===limit||e===end)return {complete:false,nodes:n,reason:stage+' '+e.message+' '+cells.length+' full cells/'+rolls+' rolls'};
  if(/Encore|Champions|snapshot|Invalid observed|shadow|No legal joint choices/i.test(e.message))return {complete:false,nodes:n,reason:'unsupported perspective snapshot'};
  throw e;
 }finally{proto.choose=orig;roots.forEach(b=>b.destroy());}
}
module.exports={runPolicy,features,replies};
