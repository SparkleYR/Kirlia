'use strict';
// Worker receives only sampled public-information worlds and semantic actions.
// Actual decisions, hidden game objects and actual future RNG do not cross.
const {owner,sim,rankPairs}=require('../../tools/strategy_eval.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {nativeLegal}=require('../../tools/practice_progress_policy.cjs');
const {privateWorldBoard,menuMap,key}=require('../../tools/recovery_actions.cjs');
const {ruleCmd}=require('../../tools/offline_arena.cjs');
const {performance}=require('node:perf_hooks');
const styles=['heuristic','aggressive','defensive'];
function pairedLower(alt,anchor){return (alt===null?-1:alt)-(anchor===null?1:anchor);}
function gate(records,n){
 if(records.length!==6||new Set(records.map(r=>r.world+'|'+r.style)).size!==6||
  records.some(r=>r.values.length!==n))return {winner:0,criteria:[]};
 const set=[];
 for(let i=1;i<n;i++){
  const ds=records.map(x=>pairedLower(x.values[i],x.values[0]));
  const positiveWorlds=new Set(records.filter((x,j)=>ds[j]>0).map(x=>x.world));
  set.push({i,lower:ds.reduce((a,b)=>a+b,0),allNoninferior:ds.every(d=>d>=0),positiveWorlds:positiveWorlds.size});
 }
 const chosen=set.filter(x=>x.allNoninferior&&x.positiveWorlds===2).sort((a,b)=>b.lower-a.lower||a.i-b.i)[0];
 return {winner:chosen?.i??0,criteria:set};
}
function next(b,i,style,check=()=>{}){
 if(!b.sides[i].requestState)return null;check();
 const legal=nativeLegal(b,i);if(!legal.length)throw Error('missing continuation menu');
 if(legal.length===1)return legal[0];
 if(b.sides[i].requestState==='move'){
  const z=rankPairs(b,b.sides[i],style).find(r=>legal.includes(r.choice));
  if(z)return z.choice;
 }
 return ruleCmd(b,i,legal,privateWorldBoard(b));
}
function play(b,joint,check){
 const pending=b.sides.map(s=>!!s.requestState);
 for(const [i,c] of joint.entries()){check();if(pending[i]&&(!c||!b.choose(b.sides[i].id,c)))throw Error('Rejected simulated action');}
}
function trace(b,c,r,world,styleIndex,check){
 // Clone so neither the root nor sibling alternatives consume RNG.
 const w=owner.clone(b),before=w.turn;
 try{
  w.prng=new sim.PRNG([5419+world*143,8423+styleIndex*41,11239+13*world,3907+23*styleIndex]);
  play(w,[c,r],check);let d=1,p=1;
  while(!w.ended&&p<20){
   if(w.sides.some(s=>s.requestState==='move')){if(d>=4)break;d++;}
   const reply=w.sides.map((_,i)=>next(w,i,i?styles[styleIndex]:'heuristic',check));play(w,reply,check);p++;
  }
  return {v:w.ended?(w.winner===w.p1.name?1:w.winner===w.p2.name?-1:0):null,phases:p,moves:d,turns:w.turn-before};
 }finally{w.destroy();}
}
function runPolicy(req,arm,emit=()=>{},opt={}){
 if(arm!=='terminal-race'||req.scenarios?.length!==2||req.candidates?.length<2||req.candidates.length>3)throw Error('Invalid terminal racing request');
 const start=performance.now(),stop=start+Math.max(0,Math.min(opt.remainingMsAtDispatch??3000,opt.softMs??2800)-45);
 const limit=opt.maxChoose,proto=sim.Battle.prototype,orig=proto.choose,cap=Error('native ceiling'),late=Error('soft clock'),roots=[];
 let n=0,records=[],rolls=0;if(!Number.isSafeInteger(limit)||limit<1)throw Error('Invalid shared budget remainder');
 const check=()=>{if(performance.now()>=stop)throw late;};
 proto.choose=function(...args){check();if(n>=limit)throw cap;n++;opt.onNode?.();return orig.apply(this,args);};
 try{
  for(const [i,s] of req.scenarios.entries()){
   check();const b=createPosition(owner,s,req.ledger,i);roots.push(b);
   const legal=owner.legal(b,0).filter(c=>s.allow_mega.own||!c.includes('mega')),m=menuMap(b.p1,legal,privateWorldBoard(b));
   if(!req.candidates.every(a=>m.get(key(a))))return {nodes:n,complete:false,reason:'mapped common slate unavailable'};
  }
  // Round-robin world/style traversal; no partial grid is ever promoted.
  for(let j=0;j<styles.length;j++)for(const [i,b] of roots.entries()){
   check();const opp=next(b,1,styles[j],check);if(!opp)return {nodes:n,complete:false,reason:'no common root reply'};
   const m=menuMap(b.p1,owner.legal(b,0),privateWorldBoard(b)),values=[],phases=[];
   for(const a of req.candidates){
    const r=trace(b,m.get(key(a)),opp,i,j,check);rolls++;values.push(r.v);phases.push(r.phases);
   }
   records.push({world:i,style:styles[j],values,phases});
  }
  check();const g=gate(records,req.candidates.length),result={nodes:n,stage:'terminal-race',complete:true,reason:g.winner?'paired terminal lower bound':'actor not dominated',
   actions:[{slate:[req.candidates[g.winner]]}],racing:{...g,records,rolls}};
  emit(result);return result;
 }catch(e){
  if(e===cap||e===late)return {nodes:n,complete:false,reason:e.message+' ('+records.length+' complete cells, '+rolls+' rolls)'};
  if(/Encore|Champions|snapshot|Hydrate|Invalid observed|unknown move|No legal joint choices/i.test(e.message))return {nodes:n,complete:false,reason:'unsupported synthetic counterfactual'};
  throw e;
 }finally{proto.choose=orig;roots.forEach(b=>b.destroy());}
}
module.exports={runPolicy,gate,trace,pairedLower,styles};
