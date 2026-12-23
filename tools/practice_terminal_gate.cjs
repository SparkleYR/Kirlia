'use strict';
// Development harness only. No product entry point. Do not change the frozen
// two-turn challenger or its evaluation to fit this stricter hypothesis.
const actor=require('./recovery_actor_policy.cjs');
const grid=require('./practice_progress_policy.cjs');
const {performance}=require('node:perf_hooks');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {decide}=require('./recovery_decision.cjs');
const {wrap}=require('./recovery_slot_remap.cjs');
function eligible(req){
 const s=req.scenarios?.[0];if(req.verification_unsupported||!s?.known_four?.own||!s.known_four.opponent)return false;
 const sides=['own','opponent'];
 if(!sides.every(k=>s[k]?.length&&s[k].length+(s.bench?.[k]?.length||0)<=2))return false;
 return sides.some(k=>{
  const actors=s[k].map(x=>x.species),p=req.ledger?.interactions?.[k];
  return actors.length===1||!!(p?.host!==p?.partner&&actors.includes(p?.host)&&actors.includes(p?.partner));
 });
}
function qualifies(p){
 if(!p||p.criterion!=='completed-outcomes'||!p.changed||!Number.isSafeInteger(p.best)||p.best<=0)return false;
 const n=p.seeds*p.replies,w=p.terminal_counts?.[p.best]?.[0],wb=p.terminal_counts?.[0]?.[0];
 if(!Number.isSafeInteger(n)||n<2||w!==n||!Number.isInteger(wb)||wb<0||wb>n||!(p.delta>0&&p.delta<=2))return false;
 // Utility is (wins - losses) / n for this criterion. Derive actor losses
 // rather than counting every non-win as a loss: a native tie has utility 0.
 const exact=wb-n*(1-p.delta),lost=Math.round(exact);
 return Math.abs(lost-exact)<1e-8&&lost>=2&&wb+lost<=n;
}
function runPolicy(req,arm,emit,opt){
 if(!eligible(req)){
  const r=actor.runPolicy(req,arm,emit,opt);return {...r,reason:'terminal: ineligible'};
 }
 let seed=null,accepted=null,compared=false;
 const r=grid.runPolicy(req,arm,e=>{
  if(e.stage==='public-actor'){seed=e;emit(e);}
  if(e.stage==='progress-grid'){
   compared=true;if(qualifies(e.progress)){accepted=e;emit(e);}
  }
 },opt);
 if(accepted)return {...accepted,reason:'terminal: accepted'};
 return {...(seed||r),nodes:r.nodes,reason:compared?'terminal: no unanimous improvement':'terminal: '+(r.reason||'eligible; no trigger')};
}
async function start(o){
 const i=o['bot-side']==='trainer'?0:1,w=new ClockWatchdog({policyModule:__filename});
 const t=performance.now();let setup;try{setup={actor:await w.warm(),total_ms:performance.now()-t};}catch(e){await w.close();throw e;}
 const journal=[],stats={computed:0,fallback:0,refined:0,expired:0,first_ms:[],final_ms:[]};
 return {i,setup,stats,journal,close:()=>w.close(),async choose(b,reg,revision,turnStart=performance.now(),legal=null){
  const menu=legal||require('./recovery_menu.cjs').arenaLegal(require('./strategy_eval.cjs').owner,b,i),tele={};
  const bound={invalidate:r=>w.invalidate(r),isCurrent:r=>w.isCurrent(r),decide(args){
   let incumbent=null;
   return w.decide({...args,map(raw){
    if(raw?.[0]?.compared_against && (!incumbent||args.map([{slate:[raw[0].compared_against]}])!==incumbent))return null;
    return args.map(raw);
   },onIncumbent(e){
    if(e.incumbent.stage==='public-actor')incumbent=e.choice;
    else if(e.incumbent.stage==='progress-grid'&&e.incumbent.complete&&qualifies(e.incumbent.progress))tele.progress=e.incumbent.progress;
    else return;
    args.onIncumbent(e);
   }});
  }};
  const z=await decide({b,i,ownTeam:reg[i],revision,watchdog:wrap(bound,b,i,menu,tele),turnStart,legal:menu,deadlineMs:3000,budget:480,excludeUnsupported:true});
  const r={...z.record,...tele,controller:'terminal-gate-development-v1'};
  if(tele.progress){r.completed_batches=1;r.reason='complete unanimous terminal comparison';}
  stats[r.generic_fallback?'fallback':'computed']++;if(r.changed_from_actor)stats.refined++;if(r.expired)stats.expired++;
  if(r.first_valid_ms!=null)stats.first_ms.push(r.first_valid_ms);stats.final_ms.push(r.final_ms);journal.push({turn:b.turn,revision,...r});return z.choice;
 }};
}
module.exports={eligible,qualifies,runPolicy,start};
