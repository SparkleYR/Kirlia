'use strict';
// Retrospective witness only. First-attempt timing/score never comes from this
// script. Recreate the already archived accepted stage by choice, then reject
// all conclusions unless the ENTIRE transcript matches its primary hash.
const fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {parse,run}=require('./offline_arena.cjs'),{wrap}=require('./recovery_slot_remap.cjs'),{decide}=require('./recovery_decision.cjs');
const base=require('./recovery_actor_policy.cjs'),experimental=require('./practice_progress_policy.cjs');
function starter(g){
 return async o=>{
  const i=g.role==='trainer'?0:1,stats={computed:0,fallback:0,refined:0,expired:0,first_ms:[],final_ms:[]},j=[];let rev=-1;
  return {i,journal:j,setup:{diagnostic:true},stats,async close(){},async choose(b,registered,revision,start,legal){
   const d=g.decisions.find(x=>x.revision===revision);if(!d||d.fallback||d.worker_exit!=='complete')throw Error('Unsupported primary stage');
   let witness=null;const w={invalidate:r=>{rev=r;},isCurrent:r=>r===rev,async decide(args){
    const policy=d.stage==='public-actor'?base:d.stage==='progress-grid'?experimental:null;if(!policy)throw Error('Unknown primary stage');
    let count=0;const got=policy.runPolicy(args.request,args.arm,e=>{
     const choice=args.map(e.actions);
     if(choice){args.onIncumbent({state_revision:revision,choice,incumbent:{...e,accepted_at:performance.now()}});witness=e;}
    },{maxChoose:480,softMs:120000,remainingMsAtDispatch:120000,onNode(){count++;}});
    return {reason:'complete',dispatch_ms:0,completion:{reason:got.reason},nodes_observed_at_cutoff:count};
   }};
   const z=await decide({b,i,ownTeam:registered[i],revision,watchdog:wrap(w,b,i,legal),turnStart:start,deadlineMs:120000,budget:480,legal,excludeUnsupported:true});
   if(!witness||z.record.stage!==d.stage||JSON.stringify(witness.progress||null)!==JSON.stringify(d.progress))throw Error('Stage outcome does not reconstruct');
   j.push({turn:b.turn,revision,choice:z.choice,accepted_stage:witness.stage});
   return z.choice;
  }};
 };
}
async function main(){
 const [evidence,folder]=process.argv.slice(2);
 if(!evidence||!folder)throw Error('Pass primary Commander rows JSONL and a NEW evidence directory');
 const rows=fs.readFileSync(evidence,'utf8').trim().split('\n').map(x=>JSON.parse(x)).filter(g=>g.role==='trainer'&&g.roster==='commander-1');
 if(rows.length!==4)throw Error('Expected the four primary Commander Trainer cells');fs.mkdirSync(folder);
 for(const g of rows){
  const prefix=path.join(folder,g.seed+'-'+g.arm),save=prefix+'.json',lines=[];
  const r=await run(parse(['--self-play','--actor','--opponent',g.roster,'--opponent-bring',g.bring,'--seed',String(g.seed),'--bot-side',g.role,'--save',save]),{print:x=>lines.push(x),startModel:starter(g)});
  if(r.transcript_sha256!==g.hash)throw Error('Primary transcript hash mismatch');fs.writeFileSync(prefix+'.log',lines.join('\n')+'\n',{flag:'wx'});
  const v=await run(parse(['--replay',save]),{print(){}});if(v.transcript_sha256!==g.hash)throw Error('Native replay mismatch');
  console.log(g.seed,g.arm,g.hash,r.outcome);
 }
}
module.exports={starter};if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
