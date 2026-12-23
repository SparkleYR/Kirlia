'use strict';
const {performance}=require('node:perf_hooks');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {decide}=require('./recovery_decision.cjs');
const {wrap}=require('./recovery_slot_remap.cjs');
async function start(o){
 const i=o['bot-side']==='trainer'?0:1,w=new ClockWatchdog({policyModule:require.resolve('./practice_progress_policy.cjs')});
 let setup;try{const t=performance.now();setup={actor:await w.warm(),total_ms:performance.now()-t};}catch(e){await w.close();throw e;}
 const journal=[],stats={computed:0,fallback:0,refined:0,expired:0,first_ms:[],final_ms:[]};
 return {i,setup,stats,journal,close:()=>w.close(),async choose(b,registered,revision,turnStart=performance.now(),legal=null){
  legal=legal||require('./recovery_menu.cjs').arenaLegal(require('./strategy_eval.cjs').owner,b,i);
  const tele={};
  const gate={invalidate:r=>w.invalidate(r),isCurrent:r=>w.isCurrent(r),async decide(args){
   let actor=null,ok=false;
   // Guard comparisons across compacted or ambiguous mappings. The actor
   // underlying the grid must map to the same *actual* accepted incumbent.
   // args.map goes through the exact same slot-remapper for both rows.
   return w.decide({...args,
    map(raw){
     if(raw?.[0]?.compared_against){const mappedBase=args.map([{slate:[raw[0].compared_against]}]);ok=actor!==null&&actor===mappedBase;if(!ok)return null;}
     return args.map(raw);
    },
    onIncumbent:e=>{if(e.incumbent.stage==='progress-grid'){if(!ok||!actor||!e.incumbent.complete)return;tele.progress=e.incumbent.progress;}
      else if(!actor)actor=e.choice;
      args.onIncumbent(e);
    }});
  }};
  const z=await decide({b,i,ownTeam:registered[i],revision,watchdog:wrap(gate,b,i,legal,tele),deadlineMs:3000,budget:480,turnStart,legal,excludeUnsupported:true});
  const r={...z.record,...tele,controller:'offline-progress-v1'};if(tele.progress){r.completed_batches=1;r.reason='complete matched two-turn comparison';}
  stats[r.generic_fallback?'fallback':'computed']++;if(r.changed_from_actor)stats.refined++;if(r.expired)stats.expired++;
  if(r.first_valid_ms!==null)stats.first_ms.push(r.first_valid_ms);stats.final_ms.push(r.final_ms);
  journal.push({turn:b.turn,revision,...r});return z.choice;
 }};
}
module.exports={start};
