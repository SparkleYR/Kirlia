'use strict';
// Offline-only actual native arena plus deployed actor controller; no external game inputs.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,ours,step}=require('./strategy_eval.cjs'),{arenaLegal}=require('./recovery_menu.cjs');
const {publicLines,ruleCmd,board}=require('./offline_arena.cjs');
const {ClockWatchdog}=require('./clock_watchdog.cjs'),stock=require('./recovery_slot_remap_bot.cjs');
const {comparator}=require('./recovery_campaign.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=o=>sha(JSON.stringify(o)),now=()=>performance.now();
const base=path.join(__dirname,'../tests/fixtures/competitive/md-progress-holdout-v1'),meta=require(base+'.json');
const buf=z.gunzipSync(fs.readFileSync(base+'.json.gz'));if(sha(buf)!==meta.sha256)throw Error('Panel digest mismatch');const panel=JSON.parse(buf).regs;
const smokeReg={...require('../tests/fixtures/competitive/md-clock-holdout-v1.json').rosters[0],id:'smoke-only',orders:['1234','3456']};
const smokeBase={id:'smoke-only',seed:4071,seat:1,ref:'independent',arm:'actor',lead:'1234',ours:'1645',shard:0};
const allowed=c=>grid().some(x=>JSON.stringify(x)===JSON.stringify(c))||['actor','progress'].some(arm=>JSON.stringify({...smokeBase,arm})===JSON.stringify(c));
const SEEDS=[31517,40231],REFS=['public-actor','independent'],ARMS=['actor','progress'];
function grid(){
 const cells=[];
 for(const [r,reg] of panel.entries())for(const [j,seed] of SEEDS.entries())for(const i of [0,1])for(const [k,ref] of REFS.entries())for(let a=0;a<2;a++){
  const alt=(r+j)%2,arm=ARMS[(r+j+i+k+a)%2];cells.push({id:reg.id,seed,seat:i+1,ref,arm,lead:reg.orders[alt],ours:['1645','3154'][alt],shard:r%4});
 }
 return cells;
}
function battle(c){
 const row=c.id==='smoke-only'?smokeReg:panel.find(r=>r.id===c.id);if(!row)throw Error('Unknown registration');
 const focus=c.seat-1,reg=focus?[row.team,ours]:[ours,row.team];
 const b=new sim.Battle({formatid:owner.format().id,seed:[525,c.seed,733,(c.seed*419)%65536],send(){},
 p1:{name:focus===0?'Practice':'Reference',team:structuredClone(reg[0])},p2:{name:focus===1?'Practice':'Reference',team:structuredClone(reg[1])}});
 return {b,reg,focus};
}
async function reference(i,type){
 const side={'bot-side':i?'opponent':'trainer'};
 if(type==='public-actor')return stock.start(side);
 const w=new ClockWatchdog({policyModule:require.resolve('./recovery_campaign_policy.cjs')});await w.warm();const journal=[];
 return {journal,close:()=>w.close(),async choose(b,reg,rev,start,legal){
  const v=await comparator({b,i,ownTeam:reg[i],revision:rev,watchdog:w,forecast:null,deadlineMs:3000,turnStart:start,legal,arm:'ref-independent'});
  journal.push({...v.record,revision:rev});await w.drain();return v.choice;
 }};
}
function journal(r,rev,elapsed,cmd,context,focus){
 if(!r||r.revision!==rev||!Number.isSafeInteger(r.native_calls)||r.native_calls<0||r.native_calls>480||!Number.isFinite(r.final_ms)||r.final_ms<0||!Number.isFinite(elapsed)||elapsed<0||r.first_valid_ms==null!==!!r.generic_fallback||r.first_valid_ms!=null&&(!Number.isFinite(r.first_valid_ms)||r.first_valid_ms<0||r.first_valid_ms>=3000||r.first_valid_ms>r.final_ms)||r.final_ms>=3000&&!r.expired)throw Error('Clock/availability/budget violation');
 if(focus&&(r.decision_budget_ms!==3000||r.native_ceiling!==480))throw Error('Mismatched arm limits');
 // All strategy diagnostics are recorded, but never a human input or private computer state.
 const clean=Object.fromEntries(Object.entries(r).filter(([k,v])=> (typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||v===null||typeof v==='string'&&/^[\w -]{1,100}$/.test(v))&&k.length<80));
 return {...clean,...(r.progress?{progress:r.progress}:{}),revision:rev,choice:cmd,context,elapsed_ms:elapsed};
}
async function one(c,file){
 if(!allowed(c))throw Error('Not a registered trial');
 const {b,reg,focus}=battle(c),phaseSteps=[],decisions=[],other=[],cpu=process.cpuUsage(),begin=now();
 let bot=null,ref=null;
 try{
  const start=c.arm==='actor'?stock.start:require('./practice_progress_bot.cjs').start,bt=now();
  bot=await start({'bot-side':focus?'opponent':'trainer','plan-challenger':c.arm==='progress',actor:c.arm==='actor'});const bot_setup_ms=now()-bt;
  const rt=now();ref=await reference(1-focus,c.ref);const ref_setup_ms=now()-rt;
  for(let rev=0;!b.ended&&rev<512;rev++){
   const phase=b.sides.map(s=>s.requestState||''),cmds=[null,null];
   for(const [i,s] of b.sides.entries()){
    if(!s.requestState)continue; const start=now(),legal=arenaLegal(owner,b,i),ours=i===focus;
    if(!legal.length)throw Error('No native action');
    if(s.requestState==='teampreview')cmds[i]='team '+(ours?c.ours:c.lead);
    else if(s.requestState==='switch')cmds[i]=ruleCmd(b,i,legal,board(publicLines(b)));
    else if(s.requestState==='move'){
     const p=ours?bot:ref,cmd=await p.choose(b,reg,rev,start,legal),elapsed=now()-start;
     const context=hash({rev,public:publicLines(b),own:s.activeRequest,legal:[...legal].sort()});
     (ours?decisions:other).push(journal(p.journal.at(-1),rev,elapsed,cmd,context,ours));cmds[i]=cmd;
    }else throw Error('Unexpected native phase');
    if(!legal.includes(cmds[i]))throw Error('Illegal action');
   }
   step(b,cmds);phaseSteps.push({phase,cmds});
  }
  if(!b.ended)throw Error('No terminal outcome');
  const end=now(),use=process.cpuUsage(cpu),summary={...c,complete:true,winner:b.winner||'draw',score:b.winner==='Practice'?1:b.winner==='Reference'?0:.5,transcript_sha:hash(publicLines(b)),turns:b.turn,
    replacements:phaseSteps.filter(p=>p.phase.includes('switch')).length,requests:phaseSteps.length,bot_setup_ms,ref_setup_ms,game_ms:end-begin,cpu_ms:(use.user+use.system)/1000,decisions,reference:other};
  fs.writeFileSync(file,JSON.stringify({c,steps:phaseSteps,terminal:{winner:summary.winner,turns:b.turn,sha:summary.transcript_sha}}),{flag:'wx',mode:0o600});
  return summary;
 }finally{b.destroy();await Promise.all([bot?.close(),ref?.close()]);}
}
function verify(file){
 const r=JSON.parse(fs.readFileSync(file));if(!allowed(r.c))throw Error('Unexpected replay cell');
 const {b}=battle(r.c);try{
  for(const s of r.steps){
   if(b.ended||JSON.stringify(b.sides.map(p=>p.requestState||''))!==JSON.stringify(s.phase))throw Error('Replay phase mismatch');
   for(const [i,p] of b.sides.entries())if(p.requestState?!arenaLegal(owner,b,i).includes(s.cmds[i]):s.cmds[i]!=null)throw Error('Replay command mismatch');step(b,s.cmds);
  }
  if(!b.ended||(b.winner||'draw')!==r.terminal.winner||b.turn!==r.terminal.turns||hash(publicLines(b))!==r.terminal.sha)throw Error('Replay terminal mismatch');
  return {verified:true,sha:r.terminal.sha};
 }finally{b.destroy();}
}
module.exports={grid,journal,one,verify};if(require.main===module)(async()=>{const [op,a,b]=process.argv.slice(2);if(op==='grid')return grid();if(op==='smoke')return one({...smokeBase,arm:a},b);if(op==='one')return one(JSON.parse(a),b);if(op==='verify')return verify(a);throw Error('Expected grid|one CELL SAVE|verify SAVE');})().then(x=>console.log(JSON.stringify(x))).catch(e=>{console.error(e.stack);process.exitCode=1;});
