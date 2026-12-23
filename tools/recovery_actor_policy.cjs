'use strict';
// Worker for the standalone arena only. No opponent Side, recording, or native
// battle is accepted from outside; every root is reconstructed from a sample.
const {performance}=require('node:perf_hooks');
const {owner,sim,rankPairs}=require('./strategy_eval.cjs');
const {value}=require('../src/python/kirlia/simulator/live-model.cjs');
const {createPosition}=require('./practice_native_position.cjs');
const {actionWeights}=require('../src/python/kirlia/simulator/manual-policy.cjs');
const {actions,key,menuMap,privateWorldBoard}=require('./recovery_actions.cjs');
function replies(b,legal){
 const by=rankPairs(b,b.p2,'heuristic').map(x=>x.choice).filter(c=>legal.has(c));
 const rows=[...new Set([...by,...legal])],out=[];
 const add=c=>{if(c&&!out.includes(c))out.push(c);};
 add(rows[0]);const guard=/\b(?:protect|detect|wideguard|quickguard|spikyshield|kingsshield|banefulbunker|silktrap|burningbulwark)\b/;
 const publicView=privateWorldBoard(b);
 const tagged=rows.map(c=>({c,a:actions(b.p2,c,publicView)||[]}));
 add(tagged.find(x=>x.a.some(a=>a.kind==='switch'))?.c);
 add(tagged.find(x=>x.a.some(a=>guard.test(a.move||'')))?.c);
 for(const c of rows){if(out.length===3)break;add(c);}
 return out.slice(0,3);
}
function runPolicy(request,arm,emit=()=>{},opt={}){
 const limit=Number(opt.maxChoose),started=performance.now();
 if(!Number.isSafeInteger(limit)||limit<1||!['recovery-seed','recovery-verify'].includes(arm)||!request?.joint||!Array.isArray(request.scenarios)||!request.scenarios.length)throw Error('Bad offline worker request');
 const stop=started+Math.max(0,Math.min(opt.remainingMsAtDispatch??18000,opt.softMs??18000));
 const budget=Error('native ceiling'),end=Error('soft deadline'),roots=[],proto=sim.Battle.prototype,original=proto.choose;let nodes=0,phase='reconstruction',attempts=0;
 const check=()=>{if(performance.now()>=stop)throw end;};
 proto.choose=function(...a){if(nodes>=limit)throw budget;check();nodes++;opt.onNode?.();return original.apply(this,a);};
 const stats=()=>({phase,transitions:attempts,nodes,worlds:roots.length});
 try{
  if(arm==='recovery-seed'&&request.scenarios.length!==1)throw Error('Public seed requires one world');
  if(arm==='recovery-verify'&&request.scenarios.length<2)throw Error('Verification requires multiple forecast worlds');
  for(let i=0;i<request.scenarios.length;i++){check();roots.push(createPosition(owner,request.scenarios[i],request.ledger,i));}
  if(arm==='recovery-seed'){
   phase='actor-menu';const b=roots[0],pub=privateWorldBoard(b),legal=owner.legal(b,0).filter(c=>request.scenarios[0].allow_mega?.own||!c.includes('mega'));
   const valid=new Set(legal);
   const all=[...actionWeights(owner,b,legal,request.ledger)].filter(([c,w])=>valid.has(c)&&Number.isFinite(w)).sort((a,z)=>z[1]-a[1]||a[0].localeCompare(z[0]));
   const seen=new Set(),slate=[];
   for(const [cmd] of all){const a=actions(b.p1,cmd,pub);if(!a)continue;const k=key(a);if(seen.has(k))continue;seen.add(k);slate.push(a);if(slate.length===12)break;}
   if(!slate.length)return {complete:false,reason:'no ranked legal action',nodes,stats:stats()};
   const out={stage:'public-actor',actions:[{slate}],nodes,complete:true,stats:stats()};check();emit(out);return out;
  }
  phase='reply-grid';
  const cand=request.candidates;
  if(!Array.isArray(cand)||cand.length<2||cand.length>3||cand.some(a=>!Array.isArray(a)||!a.length))throw Error('Expected two or three semantic challenger actions');
  const maps=[],responses=[],base=[];
  for(const [i,b] of roots.entries()){
   check();const ours=owner.legal(b,0).filter(c=>request.scenarios[i].allow_mega?.own||!c.includes('mega'));
   const their=owner.legal(b,1).filter(c=>request.scenarios[i].allow_mega?.opponent||!c.includes('mega'));
   maps.push(menuMap(b.p1,ours,privateWorldBoard(b)));responses.push(replies(b,new Set(their)));base.push(value(b,request.scenarios[i].known_four));
  }
  const candidates=cand.filter(a=>maps.every(m=>!!m.get(key(a))));
  if(candidates.length<2||key(candidates[0])!==key(cand[0])||responses.some(z=>!z.length))return {complete:false,reason:'no comparable incumbent',nodes,stats:stats()};
  const scores=[];
  for(const a of candidates){
   let sum=0,worst=Infinity,cells=0;
   for(const [i,b] of roots.entries())for(const reply of responses[i]){
    check();b.prng=new sim.PRNG([2381,1+i,2903,9481]);attempts++;
    const advanced=owner.advanceBattle(b,[maps[i].get(key(a)),reply]);
    try{const v=value(advanced,request.scenarios[i].known_four)-base[i];if(!Number.isFinite(v))throw Error('nonfinite outcome');sum+=v;worst=Math.min(worst,v);cells++;}finally{advanced.destroy();}
   }
   scores.push(.65*sum/cells+.35*worst);
  }
  // No partial grid may supplant the incumbent. A tie stays with the actor.
  check();let win=0;for(let j=1;j<scores.length;j++)if(scores[j]>scores[win]+1e-9)win=j;
  const out={stage:'verified-grid',actions:[{slate:[candidates[win]]}],nodes,complete:true,stats:stats(),cells:attempts,candidate_count:candidates.length};emit(out);return out;
 }catch(e){if(e!==budget&&e!==end)throw e;return {complete:false,nodes,reason:e===budget?'native ceiling':'soft deadline',stats:stats()};}
 finally{proto.choose=original;for(const b of roots)b.destroy();}
}
module.exports={runPolicy,replies};
