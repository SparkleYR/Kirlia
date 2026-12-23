'use strict';
// Complete offline local native matches only. No capture, device, or network adapters.
const fs=require('node:fs'),{Worker}=require('node:worker_threads'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,ours,step}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{publicLines,board,ruleCmd}=require('../../tools/offline_arena.cjs');
const stock=require('../../tools/recovery_slot_remap_bot.cjs'),{ClockWatchdog}=require('../../tools/clock_watchdog.cjs'),{comparator}=require('../../tools/recovery_campaign.cjs'),{snapshot}=require('../../tools/oracle_teacher_v2.cjs');
const panel=require('./panel.json').rosters,arms=['actor','empirical','robust','generous'],refs=['public-actor','independent'],seeds=[51679,57221];
const now=()=>performance.now(),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
if(crypto.createHash('sha256').update(fs.readFileSync(require.resolve('../../tools/oracle_teacher_v2.cjs'))).digest('hex')!=='1a42751d5c38c10b61c21912eb261a53fad5a33c3cab7fc6a6cfd712e9fa194b')throw Error('Wrong oracle source');
const smoke={id:'synthetic-dev',seed:6931,seat:1,ref:'independent',arm:'robust',lead:'1234',own:'1645',r:0,j:0};
const smokeRow={team:require('../../tests/fixtures/competitive/md-clock-holdout-v1.json').rosters[0].team};
function grid(){const out=[];for(const [r,p] of panel.entries())for(const [j,seed] of seeds.entries())for(const [k,ref] of refs.entries())for(const i of [0,1])for(let a=0;a<4;a++){let alt=(r+j)%2;out.push({id:p.id,seed,seat:i+1,ref,arm:arms[(a+r+j+k+i)%4],lead:p.brings[alt],own:['1645','3154'][alt],r,j});}return out;}
function check(c){if(hash(c)!==hash(smoke)&&!grid().some(x=>hash(x)===hash(c)))throw Error('Unregistered cell');}
function battle(c){check(c);const i=c.seat-1,row=c.id===smoke.id?smokeRow:panel[c.r],reg=i?[row.team,ours]:[ours,row.team];
 const b=new sim.Battle({formatid:owner.format().id,seed:[363,c.seed,1357,c.seed*619%65536],send(){},p1:{name:i?'Reference':'Practice',team:structuredClone(reg[0])},p2:{name:i?'Practice':'Reference',team:structuredClone(reg[1])}});return {b,reg,i};}
async function reference(i,ref){
 if(ref==='public-actor')return stock.start({'bot-side':i?'opponent':'trainer'});
 const w=new ClockWatchdog({policyModule:require.resolve('../../tools/recovery_campaign_policy.cjs')});await w.warm();
 const journal=[];return {journal,close:()=>w.close(),async choose(b,reg,rev,start,legal){
  const v=await comparator({b,i,ownTeam:reg[i],revision:rev,watchdog:w,forecast:null,deadlineMs:3000,turnStart:start,legal,arm:'ref-independent'});journal.push(v.record);await w.drain();return v.choice;}};
}
class Teacher{
 constructor(){this.worker=null;this.id=0;this.ready=null;this.pending=null;}
 make(){if(this.worker)return;const w=new Worker(require.resolve('./worker.cjs'));this.worker=w;this.ready=new Promise((resolve,reject)=>{w.once('message',v=>v.warm?resolve():reject(Error('Not warm')));w.once('error',reject);});w.on('error',e=>{if(this.worker===w&&this.pending)this.pending(e);});}
 async warm(){this.make();await this.ready;}
 async run(b,i,legal,actorChoice,opts){
 const id=++this.id,buf=new SharedArrayBuffer(4),ctr=new Int32Array(buf);
 const bytes=snapshot(b);if(bytes===null)return {censored:false,reason:'pending actions withheld',native_calls:0};
 const t=now();if(t>=opts.deadline)return {censored:true,reason:'snapshot past deadline',native_calls:0};
 this.make();const w=this.worker,ready=this.ready;
 return new Promise((res,rej)=>{let settled=false,posted=false;
  const tidy=()=>{this.pending=null;clearTimeout(timer);w.off('message',on);};
  const expire=()=>{if(settled)return;settled=true;tidy();this.worker=null;this.ready=null;this.retire=w.terminate();res({censored:true,reason:posted?'worker cut at deadline':'worker warming past deadline',native_calls:Atomics.load(ctr,0),lower_bound:true});};
  const on=v=>{if(v.id!==id)return;if(now()>=opts.deadline){expire();return;}if(settled)return;settled=true;tidy();if(v.error)rej(Error(v.error));else res({...v.r,censored:false});};
  const timer=setTimeout(expire,Math.ceil(opts.deadline-now()));this.pending=e=>{if(!settled){settled=true;tidy();rej(e);}};
  w.on('message',on);ready.then(()=>{if(settled||now()>=opts.deadline){expire();return;}posted=true;w.postMessage({...opts,bytes,i,legal,actorChoice,buffer:buf,id});},e=>this.pending?.(e));
 });
 }
 async close(){await this.retire;await this.worker?.terminate();}
}
const clean=r=>({first_ms:r.first_valid_ms,last_ms:r.final_ms,fallback:r.generic_fallback,expired:r.expired,native_calls:r.native_calls});
async function one(c){
 const {b,reg,i}=battle(c),t0=now(),cpu=process.cpuUsage(),steps=[],decisions=[],referenceDecisions=[];let bot=null,ref=null,teacher=null;
 try{bot=await stock.start({'bot-side':i?'opponent':'trainer'});ref=await reference(1-i,c.ref);if(c.arm!=='actor'){teacher=new Teacher();await teacher.warm();}const setup=now()-t0;
  for(let rev=0;!b.ended&&rev<512;rev++){
   const phase=b.sides.map(s=>s.requestState||''),cmds=[null,null];
   for(const [j,s] of b.sides.entries()){
    if(!s.requestState)continue;const t=now(),legal=arenaLegal(owner,b,j),f=j===i;
    if(s.requestState==='teampreview')cmds[j]='team '+(f?c.own:c.lead);
    else if(s.requestState==='switch')cmds[j]=ruleCmd(b,j,legal,board(publicLines(b)));
    else if(s.requestState==='move'){
      const p=f?bot:ref,choice=await p.choose(b,reg,rev,t,legal);cmds[j]=choice;const r=clean(p.journal.at(-1)),ctx=hash({rev,public:publicLines(b),own:s.activeRequest,legal:[...legal].sort()});
      if(f){const d=c.arm==='generous'?18000:3000,cap=c.arm==='generous'?2880:480,anchorElapsed=now()-t;
       let or={native_calls:0,reason:c.arm==='actor'?'no teacher':'no timely actor',censored:false};
       if(c.arm!=='actor'&&!r.fallback&&anchorElapsed<d){or=await teacher.run(b,i,legal,choice,{seed:2208411+rev*127,deadline:t+d,maxTransitions:cap/2,maxNativeCalls:Math.max(0,cap-r.native_calls),mode:c.arm==='empirical'?'empirical':'robust'});}
       if(or.native_calls+r.native_calls>cap)throw Error('Exceeded shared cap');if(!or.censored&&or.stage==='completed terminal blocks'&&now()<t+d){if(or.completed_blocks<2||!legal.includes(or.choice))throw Error('Invalid refinement');cmds[j]=or.choice;}
       const end=now()-t;decisions.push({rev,turn:b.turn,context:ctx,actor:choice,actual:cmds[j],first_ms:r.first_ms,actor_return_ms:anchorElapsed,final_ms:Math.min(d,end),elapsed_ms:end,delivery_overrun:end>=d,expired:r.expired||or.censored||end>=d,generic_fallback:r.fallback,native_calls:r.native_calls+or.native_calls,actor_calls:r.native_calls,oracle:or,stage:cmds[j]!==choice?'changed':!r.fallback?'held actor':'generic fallback'});
      }else referenceDecisions.push({...r,rev,turn:b.turn,actual:choice,context:ctx});
    }else throw Error('Unknown phase: '+s.requestState);
    if(!legal.includes(cmds[j]))throw Error('Illegal native command: '+cmds[j]);
   }
   step(b,cmds);steps.push({phase,cmds});
  }
  if(!b.ended)throw Error('Truncated game');const use=process.cpuUsage(cpu);return {c,steps,decisions,reference:referenceDecisions,terminal:{winner:b.winner||'draw',turns:b.turn,sha:hash(publicLines(b))},game_ms:now()-t0,setup_ms:setup,cpu_ms:(use.user+use.system)/1000};
 }finally{b.destroy();await Promise.all([bot?.close(),ref?.close(),teacher?.close()]);}
}
function verify(r){const {b}=battle(r.c);try{for(const {phase,cmds} of r.steps){if(b.ended||hash(b.sides.map(s=>s.requestState||''))!==hash(phase))throw Error('Replay phase');for(const [i,s] of b.sides.entries())if(s.requestState?!arenaLegal(owner,b,i).includes(cmds[i]):cmds[i]!==null)throw Error('Replay action');step(b,cmds);}if(!b.ended||hash(publicLines(b))!==r.terminal.sha||(b.winner||'draw')!==r.terminal.winner||b.turn!==r.terminal.turns)throw Error('Replay mismatch');return true;}finally{b.destroy();}}
if(require.main===module)(async()=>{const [op,a]=process.argv.slice(2);if(op==='grid')return grid();if(op==='verify')return verify(JSON.parse(fs.readFileSync(a)));if(op==='smoke'){const x=await one(smoke);verify(x);return x;}if(op==='one')return one(grid()[Number(a)]);throw Error('grid|one INDEX|smoke|verify FILE');})().then(x=>console.log(JSON.stringify(x))).catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={grid,one,verify,smoke};
