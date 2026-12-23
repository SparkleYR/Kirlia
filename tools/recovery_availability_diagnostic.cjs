'use strict';
// Separate unscored local diagnostic. It never changes the original cohort,
// original policy, or uses a captured private state. A fresh native game must
// reproduce the archived terminal transcript AND every actor command digest
// before its representative state can explain that cohort row.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {run,parse,publicLines}=require('./offline_arena.cjs');
const {arenaLegal}=require('./recovery_menu.cjs');
const {buildSample,menuPub}=require('./recovery_projection.cjs');
const {actions,key,menuMap}=require('./recovery_actions.cjs');
const {runPolicy}=require('./recovery_actor_policy.cjs');
const {owner}=require('./strategy_eval.cjs');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
function diagnose(b,i,own,revision,legal){
 const lines=publicLines(b),{sample,pub,unsupported}=buildSample({b,i,ownTeam:own,revision,lines});
 const side=b.sides[i],before={actual_own_slots:side.active.map((m,n)=>({slot:n,species:m?.species.id??null,fainted:!!m?.fainted})),
  perceived_foe: ['a','b'].map((k,n)=>({slot:n,species:pub.active['p'+(2-i)+k]?.species??null,hp:pub.active['p'+(2-i)+k]?.hp??null})),
  legal_count:legal.length,public_unsupported:unsupported};
 if(!sample)return {...before,projection_missing:true};
 const ownPub=menuPub(side,pub),map=menuMap(side,legal,ownPub),actual=legal.map(c=>actions(side,c,ownPub)).filter(Boolean);
 const noSlot=a=>JSON.stringify(a.map(x=>[x.actor,x.kind,x.move??null,x.switch_to??null,x.target_side??null,x.target??null,x.mega??null]).sort((x,y)=>JSON.stringify(x).localeCompare(JSON.stringify(y))));
 const diagnosticActual=new Set(actual.map(noSlot));
 const req={joint:true,scenarios:[sample.scenario],ledger:sample.ledger};let emitted=null,thrown=null,result=null;
 try{result=runPolicy(req,'recovery-seed',x=>{emitted=x;},{maxChoose:480,remainingMsAtDispatch:3000,softMs:2985});}
 catch(e){thrown=String(e?.message||e);}
 const slate=emitted?.actions?.[0]?.slate||result?.actions?.[0]?.slate||[];
 return {...before,projected_own_slots:sample.scenario.own.map((m,n)=>({slot:n,species:m.species})),
  actual_unique_mapped_keys:[...map.values()].filter(Boolean).length,actual_semantic_keys:map.size,
  native_calls:result?.nodes??emitted?.nodes??null,worker_stage:result?.stage??null,worker_reason:result?.reason??null,
  worker_error_sha:thrown?sha(thrown):null,worker_emitted:!!emitted,worker_complete:result?.complete??null,
  slate_len:slate.length,exact_legal_rows:slate.filter(a=>!!map.get(key(a))).length,
  rows_matching_for_diagnosis_if_slot_ignored:slate.filter(a=>diagnosticActual.has(noSlot(a))).length,
  sampled_slate:slate.slice(0,3),actual_sample_keys:actual.slice(0,3)};
}
async function main(){
 const [file,models,db,roster='recovery-top-3',seed0='61031',role='trainer',arm='stock',out]=process.argv.slice(2),seed=Number(seed0);
 const rows=fs.readFileSync(file,'utf8').trim().split('\n').slice(1).map(JSON.parse);
 const prior=rows.find(r=>r.roster===roster&&r.seed===seed&&r.role===role&&r.arm===arm);
 if(!prior?.complete||!prior.replay_verified)throw Error('Expected exact archived terminal cell');
 const targets=new Set(prior.decisions.filter(d=>d.generic_fallback&&d.reason==='actor unavailable'&&d.actor_exit==='complete').map(d=>d.revision));
 if(!targets.size)throw Error('Cell has no complete positive-native actor fallback');
 const temp=fs.mkdtempSync(path.join(path.dirname(file),'availability-diagnostic-private-')),save=path.join(temp,'replay.json'),observations=[],receipts=[];
 try{
  const hook=require(arm==='stock'?'./recovery_actor.cjs':'./recovery_availability_bot.cjs').start;
  const report=await run(parse(['--self-play','--actor-first','--models',models,'--database',db,'--opponent',roster,'--opponent-bring',prior.bring,
   '--seed',String(seed),'--bot-side',role,'--save',save]),{print:()=>{},startModel:async o=>{
    const bot=await hook(o),original=bot.choose.bind(bot);return {...bot,async choose(b,reg,rev,start,legal){
     const cmd=await original(b,reg,rev,start,legal),i=bot.i;
     receipts.push({revision:rev,command_sha:sha(cmd)});
     if(targets.has(rev))observations.push({revision:rev,turn:b.turn,command_sha:sha(cmd),...diagnose(b,i,reg[i],rev,legal||arenaLegal(owner,b,i))});
     return cmd;
    }};
   }});
  const replay=await run(parse(['--replay',save]),{print:()=>{}});
  if(report.status!=='complete'||replay.transcript_sha256!==report.transcript_sha256)throw Error('Independent native replay failed');
  const match=report.transcript_sha256===prior.transcript_sha&&receipts.length===prior.decisions.length&&receipts.every((r,k)=>
   r.revision===prior.decisions[k].revision&&r.command_sha===prior.decisions[k].command_sha);
  const packet={schema:'recovery-availability-no-map-diagnostic-v1',arm,roster,seed,role,bring:prior.bring,
   terminal_transcript_sha:report.transcript_sha256,archived_transcript_sha:prior.transcript_sha,entire_archived_transcript_and_actor_commands_match:match,
   independent_replay_verified:true,unscored:true,observations};
  if(out)fs.writeFileSync(out,JSON.stringify(packet,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify(packet,null,2));
  if(!match)process.exitCode=2;
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
if(require.main===module)main().catch(e=>{console.error(e.stack||e.message);process.exitCode=1;});
module.exports={diagnose};
