'use strict';
// Post-hoc diagnostic, NOT a third arm. Independent root portfolios may reveal
// a choice point that was missed even before the discovery/confirmation race.
const {owner}=require('./strategy_eval.cjs');
const {createPosition}=require('./practice_native_position.cjs');
const {focusCases,finish}=require('./practice_winpath_positions.cjs');
const {position}=require('./endgame_guidance_fixtures.cjs');
const {portfolio}=require('./endgame_guidance.cjs');
const fs=require('node:fs');
function expand(f,r){
 const {scenario,ledger}=position(owner,f,r.role),b=createPosition(owner,scenario,ledger);
 try{
  const seeds=[41479,42509,43117,44449],scores={...r.scores};
  for(const c of portfolio(b,0,8,true))if(!scores[c])scores[c]=seeds.map(n=>finish(b,c,n));
  const sensitive=seeds.some((_,i)=>new Set(Object.values(scores).map(z=>z[i]).filter(v=>v!==null)).size>1);
  const omittedSeparable=seeds.filter((_,i)=>Object.entries(scores).some(([c,z])=>!(c in r.scores)&&z[i]!=null&&r.actor_score[i]!=null&&z[i]>r.actor_score[i])).length;
  const count=z=>z.every(x=>x!==null)?z.reduce((a,v)=>a+v,0):null;
  const better=Object.entries(scores).filter(([c,z])=>!r.scores[c]&&count(z)!=null&&count(r.actor_score)!=null&&count(z)>count(r.actor_score));
  return {id:r.id,role:r.role,scope:'post-hoc coverage only',nominees:Object.keys(r.scores).length,probe:Object.keys(scores).length,sensitive,omittedSeparable,better,scores};
 }finally{b.destroy();}
}
if(require.main===module){for(const l of fs.readFileSync(process.argv[2],'utf8').trim().split('\n')){
 const r=JSON.parse(l),f=focusCases.find(f=>f.id===r.id);console.log(JSON.stringify(expand(f,r)));
}}
