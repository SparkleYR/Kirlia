'use strict';
// Fault injection, not evidence that the worker normally times out. The
// controlled actor is deliberately silent until its monotonic acceptance
// cutoff. It may not inspect the opponent. Opposing policy is a real actor.
const fs=require('node:fs'),zlib=require('node:zlib'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {game}=require('./practice_survival_trial.cjs');
const {start}=require('./recovery_slot_remap_bot.cjs');
const {selectReserve}=require('./practice_spread_reserve.cjs');
const manifest=require('../tests/fixtures/competitive/md-progress-holdout-v1.json');
const buf=zlib.gunzipSync(fs.readFileSync(require.resolve('../tests/fixtures/competitive/md-progress-holdout-v1.json.gz')));
if(crypto.createHash('sha256').update(buf).digest('hex')!==manifest.sha256)throw Error('Holdout checksum mismatch');
const regs=JSON.parse(buf).regs;
// Choose two relevant registrations and two off-archetype controls, before
// observing outcomes. Each gets both seats against the same frozen policy.
const ids=['progress-2','progress-6','progress-3','progress-5'];
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const deadlineMs=150,orders={'progress-2':'3612','progress-6':'1526','progress-3':'1234','progress-5':'1234'};
const confirmation={
 'recovery-top-3':['5412','4563'], 'recovery-tailwind':['1256','2134'],
 'recovery-top-2':['6513','2134'], 'recovery-top-4':['3412','1236']
};
const sealed={
 'recovery-top-6':['4653','6524'], 'recovery-top-3':['5463','4526'],
 'recovery-top-1':['3524','6413'], 'recovery-top-4':['4316','5234']
};
function stalled(){
 let revision=-1;return {warm:async()=>({fault:'actor silent'}),close:async()=>{},invalidate:r=>{revision=r;},isCurrent:r=>r===revision,
 async decide(x){while(performance.now()<x.deadlineAt)await new Promise(done=>setTimeout(done,Math.max(1,Math.ceil(x.deadlineAt-performance.now()))));
 return {timed_out:true,reason:'injected actor silence',nodes_observed_at_cutoff:0,dispatch_ms:null,stale:revision!==x.stateRevision};}};
}
function intermittent(){
 const real=new ClockWatchdog({policyModule:require.resolve('./recovery_actor_policy.cjs')}),silent=stalled();
 let calls=0;return {warm:()=>real.warm(),close:()=>real.close(),invalidate:r=>{real.invalidate(r);silent.invalidate(r);},
  isCurrent:r=>real.isCurrent(r),decide:x=>++calls<=2?silent.decide(x):real.decide(x)};
}
async function main(){
 const args=process.argv.slice(2),mode=args[0]?.startsWith('--')?args.shift():'--total';
 if(!['--first-two','--confirm','--sealed','--repair','--total'].includes(mode))throw Error('Unknown outage design');
 const second=mode==='--sealed',confirm=mode==='--confirm'||second,repair=mode==='--repair',partial=mode!=='--total',panel=second?sealed:confirmation,pool=confirm?Object.keys(panel):repair?['progress-2']:ids;
 const [out,...group]=args,limit=partial?3000:deadlineMs,seeds=second?[64217,64709]:confirm?[62971,63529]:repair?[61943]:partial?[61943,62311]:[61943];if(!out||!group.length||group.some(x=>!pool.includes(x)))throw Error('output.jsonl followed by progress-2 progress-6 progress-3 progress-5');
 const fd=fs.openSync(out,'wx');
 try{for(const id of group)for(const seed of seeds)for(const seat of [0,1])for(const arm of (seat+pool.indexOf(id)+seeds.indexOf(seed))%2?['reserve','stock']:['stock','reserve']){
  const cell={id,seed,seat,bring:confirm?panel[id][seeds.indexOf(seed)]:orders[id],arm,mode:mode.slice(2),deadline_ms:limit};
  const r=await game(cell,{startControlled:o=>start(o,{reserve:arm==='reserve'?selectReserve:null,deadlineMs:limit,deliveryMarginMs:15,makeWatchdog:partial?intermittent:stalled}),
   ...(confirm?{}:{opponentPaste:regs.find(x=>x.id===id).team}),summarize:(_proto,bots,s)=>({decisions:bots[s].journal.map(x=>({
    kind:x.fallback_kind,reason:x.reserve?.reason,threat:x.reserve?.threat,available:x.backup_first_ms??null,ready:x.reserve?.ready_ms??null,final:x.final_ms,
    changed:x.reserve?.changed||false,deadline_missed:x.final_ms>=limit,actor_timeout:x.actor_exit==='injected actor silence',native:x.native_calls
   }))})});
  fs.writeSync(fd,JSON.stringify({...cell,...r})+'\n');console.log(id,seat,arm,r.score);
 }}finally{fs.closeSync(fd);}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={stalled,ids,deadlineMs};
