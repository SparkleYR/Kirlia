'use strict';
// Standalone synthetic practice and postgame evidence. Never connects to an active game.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,ours,step}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {publicLines,board,ruleCmd}=require('../../tools/offline_arena.cjs'),stock=require('../../tools/recovery_slot_remap_bot.cjs');
const {ClockWatchdog}=require('../../tools/clock_watchdog.cjs'),{comparator}=require('../../tools/recovery_campaign.cjs');
const cfg={schema:'shared-slate-event-test-1',ref:['actor','independent'],seeds:[57317,60821],budget_ms:3000,game_limit:360,native_pin:'362d3972f02ecc7a1cf69de7d4415e37754202df'};
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'),filehash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),now=()=>performance.now(),here=__dirname;
const learn=()=>require('../shared_student_v2/student.cjs');
function readModel(f){return learn().validate(JSON.parse(fs.readFileSync(f)));}
function manifest(){return JSON.parse(fs.readFileSync(path.join(here,'panel.json')));}
const demoTeam=()=>require('../../tests/fixtures/competitive/md-clock-holdout-v1.json').rosters[0].team;
function grid(man){const out=[];for(const [r,p] of man.rosters.entries())for(const [k,ref] of cfg.ref.entries())for(const [j,seed] of cfg.seeds.entries())for(const seat of [0,1])for(let a=0;a<2;a++){const ord=(r+j)%2;out.push({r:r,id:p.id,seat,ref,seed,own:['1645','3154'][ord],lead:p.brings[ord],arm:['actor','student'][(a+r+k+j+seat)%2]});}return out;}
function make(c,man){const opp=c.r===-1?demoTeam():man.rosters[c.r].team;
 const reg=c.seat?[opp,ours]:[ours,opp],b=new sim.Battle({formatid:owner.format().id,seed:[381,c.seed,1903,c.seed*787%65536],send(){},p1:{name:c.seat?'Reference':'Practice',team:structuredClone(reg[0])},p2:{name:c.seat?'Practice':'Reference',team:structuredClone(reg[1])}});
 return {b,reg};}
async function bot(seat,kind){
 if(kind==='actor')return stock.start({'bot-side':seat?'opponent':'trainer'});
 const w=new ClockWatchdog({policyModule:require.resolve('../../tools/recovery_campaign_policy.cjs')});await w.warm();const journal=[];
 return {journal,close:()=>w.close(),async choose(b,r,rev,t,legal){const z=await comparator({b,i:seat,ownTeam:r[seat],revision:rev,watchdog:w,forecast:null,deadlineMs:cfg.budget_ms,turnStart:t,legal,arm:'ref-independent'});journal.push(z.record);await w.drain();return z.choice;}};
}
// Both the actor and legal-menu enumeration run on discarded fixed-RNG clones.
// The previous native ranker's RNG consumption must not change the real match.
function isolation(b){const w=owner.clone(b);w.prng=new sim.PRNG([123,456,789,1011]);return w;}
const synthetic=(arm='actor',ref='actor')=>({r:-1,id:'synthetic-demo',seat:0,seed:6713,ref,arm,own:'1645',lead:'1234'});
async function play(c,man,model,diagnostic=false){
 const {b,reg}=make(c,man),players=[],decisions=[],steps=[],cpu=process.cpuUsage(),begun=now();let setup;
 try{
 for(let i=0;i<2;i++)players.push(await bot(i,i===c.seat?'actor':c.ref));setup=now()-begun;
 while(!b.ended&&steps.length<cfg.game_limit){const rev=steps.length,phase=b.sides.map(s=>s.requestState||''),cmds=[null,null];
 // Ask both sides before submitting either command. No pending hidden action exists.
 for(let i=0;i<2;i++){if(!phase[i])continue;
 const t=now(),deadline=t+cfg.budget_ms,w=isolation(b),regView=[null,null];regView[i]=reg[i];
 try {const legal=arenaLegal(owner,w,i);if(!legal.length)throw Error('Empty native menu');
 if(phase[i]==='teampreview'){cmds[i]='team '+(i===c.seat?c.own:c.lead);}
 else if(phase[i]==='switch'){const r=ruleCmd(w,i,legal,board(publicLines(w)));cmds[i]=legal.includes(r)?r:legal[0];}
 else if(phase[i]==='move'){
 const p=players[i],actor=await p.choose(w,regView,rev,t,legal),elapsedActor=now()-t,record=p.journal.at(-1),focal=i===c.seat;
 if(!legal.includes(actor)||!Number.isInteger(record.native_calls)||record.native_calls<0||record.native_calls>480)throw Error('Invalid actor/reference results');
 let cmd=actor,readout=null,ctxHash=null;
 if(focal&&c.arm==='student'&&!record.generic_fallback&&now()<deadline){
 const s=learn(),start=now(),ctx=s.makePublicContext(w.sides[i],reg[i],i,publicLines(w));
 // Public selection key does not contain opponent fields, future seed or command.
 ctxHash=hash(ctx);const z=s.rank(model,w.dex,ctx,legal,actor,deadline,{diagnostic});
 if(!z||!legal.includes(z.choice))throw Error('Invalid student result');
 const timely=now()<deadline;if(timely)cmd=z.choice;
 readout={choice:z.choice,accepted:timely,changed:cmd!==actor,recommended:z.choice!==actor,unsupported:!!z.unsupported,tardy:!timely||!!z.tardy,reason:z.reason??null,gain:Number.isFinite(z.gain)?z.gain:null,ms:now()-start};}
 cmds[i]=cmd;const raw=now()-t;
 decisions.push({rev,turn:b.turn,seat:i,focal,actor,cmd,generic_fallback:!!record.generic_fallback,expired:!!record.expired,actor_first_ms:record.first_valid_ms,actor_total_ms:elapsedActor,raw_ms:raw,deadline_breach:raw>=cfg.budget_ms,reported_native_choose:record.native_calls,count_lower_bound:!!record.count_lower_bound,public_context_sha256:ctxHash,readout});
 }else throw Error('Unexpected phase');
 if(!legal.includes(cmds[i]))throw Error('Choice not in native menu');
 }finally{w.destroy();}
 }
 for(let j=0;j<2;j++)if(phase[j]&&!b.choose(b.sides[j].id,cmds[j]))throw Error('Native rejected command');steps.push({phase,cmds});
 }
 if(!b.ended)throw Error('Match censored by registered request cap');
 const elapsed=now()-begun,usage=process.cpuUsage(cpu);
 return {c,status:'complete',steps,decisions,setup_ms:setup,game_ms:elapsed,cpu_ms:(usage.user+usage.system)/1000,terminal:{winner:b.winner||'draw',turns:b.turn,sha:hash(publicLines(b))}};
 }finally{b.destroy();await Promise.all(players.map(p=>p.close()));}
}
async function main(){
 if(owner.runtime.revision!==cfg.native_pin)throw Error('Wrong native revision');
 const [op,...a]=process.argv.slice(2);if(op==='grid')return grid(manifest());
 if(op==='demo'){
 const arg=k=>{const i=a.indexOf(k);return i<0?null:a[i+1]},f=arg('--model'),save=arg('--save');if(!save)throw Error('demo requires --save NEW.json');
 const c=synthetic(f?'student':'actor'),man={rosters:[]},result=await play(c,man,f?readModel(f):null,a.includes('--diagnostic'));
 require('./verify.cjs').independent(result,man);fs.writeFileSync(save,JSON.stringify(result)+'\n',{flag:'wx'});return {file:save,winner:result.terminal.winner,turns:result.terminal.turns,verified:true};}
 if(op==='verify'){const r=JSON.parse(fs.readFileSync(a[0]));require('./verify.cjs').independent(r,r.c.r===-1?{rosters:[]}:manifest());return {file:a[0],winner:r.terminal.winner,turns:r.terminal.turns,verified:true};}
 if(op==='shard'){
 const [modelFile,lockFile,startS,strideS,out]=a,start=+startS,stride=+strideS,lock=JSON.parse(fs.readFileSync(lockFile)),man=manifest(),g=grid(man),m=readModel(modelFile);
 if(!Number.isInteger(start)||!Number.isInteger(stride)||start<0||stride<1||start>=stride||lock.model_sha256!==filehash(modelFile)||lock.panel_sha256!==filehash(path.join(here,'panel.json'))||lock.source_hashes[path.basename(__filename)]!==filehash(__filename))throw Error('Seal rejected');
 for(const [p,sha] of Object.entries(lock.source_hashes))if(filehash(path.resolve(here,p))!==sha)throw Error('Unfrozen source '+p);
 fs.mkdirSync(out,{recursive:true});for(let j=start;j<g.length;j+=stride){
 const c=g[j],dest=path.join(out,String(j).padStart(3,'0')+'.json');
 // Irrevocably log first attempt before the game; never replay an interruption as a first observation.
 const fd=fs.openSync(dest+'.started','wx');fs.closeSync(fd);
 let result;try{result=await play(c,man,m,lock.diagnostic);require('./verify.cjs').independent(result,man);}catch(e){result={c,status:'failed',reason:e.stack};}
 fs.writeFileSync(dest,JSON.stringify(result)+'\n',{flag:'wx'});console.error(j,result.status);
 }return {shard:start,cells:g.filter((_,j)=>j%stride===start).length};}
 throw Error('grid | demo [--model FILE] [--diagnostic] --save NEW.json | verify GAME.json | shard MODEL LOCK START STRIDE OUT');
}
if(require.main===module)main().then(x=>console.log(JSON.stringify(x))).catch(e=>{console.error(e.stack);process.exitCode=1;});module.exports={cfg,grid,make,play,hash,isolation,synthetic};
