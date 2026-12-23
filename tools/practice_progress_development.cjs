'use strict';
// Smoke/outcome development panel only: NOT unseen tournament registrations.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {performance}=require('node:perf_hooks');
const {parse,run}=require('./offline_arena.cjs');
const rosters=['snow-1','commander-1','trick-room-1','rain-1'];
function plan(terminal=false){
 const cells=[];for(const [i,r] of rosters.entries())for(const [j,seed] of (terminal?[43141,43173]:[43109,43112]).entries())for(const [k,role] of ['trainer','opponent'].entries()){
  const arms=['actor',terminal?'terminal-gate':'plan-challenger'];if((i+j+k)%2)arms.reverse();
  for(const arm of arms)cells.push({roster:r,seed,role,arm,bring:j?'1256':'1234'});
 }return cells;
}
async function execute(c){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kirlia-practice-dev-')),save=path.join(tmp,'battle.json');
 try{
  const start=performance.now(),cpu=process.cpuUsage();
  const terminal=c.arm==='terminal-gate',routed=terminal?'actor':c.arm;
  const out=await run(parse(['--self-play','--'+routed,'--opponent',c.roster,'--opponent-bring',c.bring,'--seed',String(c.seed),'--bot-side',c.role,'--save',save]),{print(){},...(terminal?{startModel:require('./practice_terminal_gate.cjs').start}:{})});
  const wall=performance.now()-start,usage=process.cpuUsage(cpu),record=JSON.parse(fs.readFileSync(save));
  if(out.status!=='complete'||record.offline_policy.controller!==(routed==='actor'?'public-actor':'progress-challenger')||out.turns<1)throw Error('Unverified controller or terminal');
  const check=await run(parse(['--replay',save]),{print(){}});if(JSON.stringify(check)!==JSON.stringify(out))throw Error('Replay mismatch');
  const j=record.offline_policy.decisions;if(j.some(d=>d.native_ceiling!==480||d.decision_budget_ms!==3000||d.native_calls>480))throw Error('Budget mismatch');
  if(terminal&&(!j.length||j.some(d=>d.controller!=='terminal-gate-development-v1')))throw Error('Terminal experiment not routed');
  const t=out.outcome==='win'?1:out.outcome==='loss'?0:.5;
  return {...c,replay_verified:true,score:c.role==='trainer'?t:1-t,turns:out.turns,wall_ms:wall,cpu_ms:(usage.user+usage.system)/1000,hash:out.transcript_sha256,
   decisions:j.map(d=>({first:d.first_valid_ms,final:d.final_ms,calls:d.native_calls,fallback:d.generic_fallback,expired:d.expired,stage:d.stage,revision:d.revision,changed:d.changed_from_actor,progress:d.progress||null,worker_exit:d.actor_exit,completion:d.actor_completion}))};
 }finally{fs.rmSync(tmp,{force:true,recursive:true});}
}
async function main(){const [arg,file,mode]=process.argv.slice(2);if(mode&&mode!=='terminal-gate')throw Error('Unknown development experiment');if(!rosters.includes(arg)||!file)throw Error('Pass one development roster ID and a NEW results JSONL path');
 const fd=fs.openSync(file,'wx');try{for(const c of plan(!!mode).filter(x=>x.roster===arg)){
  let result;try{result=await execute(c);}catch(e){result={...c,failed:String(e.message)};}
  fs.writeSync(fd,JSON.stringify(result)+'\n');fs.fsyncSync(fd);console.log(c.roster,c.seed,c.role,c.arm,result.score??result.failed);
 }}finally{fs.closeSync(fd);}
}
module.exports={plan,execute};if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
