'use strict';
// Native simulation throughput experiment. Every attempted joint step is on a
// locally isolated hypothetical world. Actual real/hidden pending submissions
// are invalid input. Both rankings are computed before either action is sent.
const {owner,rankPairs}=require('../../tools/strategy_eval.cjs');
const {fastNext,slotOptions,direct}=require('../native_rank_prefix/next.cjs');
function top(b,i,style,check){
 const sets=slotOptions(b,i);if(!sets)return null;
 for(const r of rankPairs(b,b.sides[i],style)){
  check();const cmd=r.choice,parts=cmd.split(', ');
  if(parts.length===sets.length&&parts.every((p,j)=>sets[j].has(p))&&direct(b,i,cmd))return cmd;
 }
 return null;
}
function assertUnsubmitted(b){
 if(b.sides.some(s=>s.requestState&&s.choice.actions.some(a=>a.choice!=='pass')))throw Error('Submitted hidden choice refused at transaction root');
}
function apply(b,phase,c,check){
 for(const [i,p] of phase.entries()){check();if(p&&(!c[i]||!b.choose(b.sides[i].id,c[i])))return false;}
 return true;
}
function reference(b,styles,check,tele={}){
 const phase=b.sides.map(s=>s.requestState||'');
 const cmds=b.sides.map((_,i)=>phase[i]?fastNext(b,i,styles[i],check,tele):null);
 if(!apply(b,phase,cmds,check))throw Error('Native continuation rejected reference choice');
 return {battle:b,phase,cmds,transaction:false};
}
function advance(b,styles,check=()=>{},tele={}){
 assertUnsubmitted(b);check();
 const phase=b.sides.map(s=>s.requestState||'');const fallback=()=>{
  tele.jointFallback=(tele.jointFallback||0)+1;return reference(b,styles,check,tele);
 };
 if(!phase.every(x=>x==='move'))return fallback();
 // Filter by exact generated native strings and previous direct target check
 // before executing. Any earlier ranked command excluded here could NOT have
 // been present in original native-legal/direct set.
 const cmds=[top(b,0,styles[0],check),top(b,1,styles[1],check)];
 if(cmds.some(c=>!c))return fallback();
 check();let trial=owner.clone(b),keep=false;
 try{
  if(apply(trial,phase,cmds,check)){
   keep=true;tele.committed=(tele.committed||0)+1;
   return {battle:trial,phase,cmds,transaction:true};
  }
  // Rejection leaves original untouched; caller uses old exact legality
  // policy. Count all native attempts in the shared caller's native cap.
  tele.rejectedProbe=(tele.rejectedProbe||0)+1;
 }finally{if(!keep)trial.destroy();}
 return fallback();
}
module.exports={advance,reference,top,assertUnsubmitted};
