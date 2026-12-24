'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,ours}=require('../../tools/strategy_eval.cjs');
const {arenaLegal}=require('../../tools/recovery_menu.cjs');
const {publicLines,board,ruleCmd}=require('../../tools/offline_arena.cjs');
const {ClockWatchdog}=require('../../tools/clock_watchdog.cjs'),{comparator}=require('../../tools/recovery_campaign.cjs');
const ctl=require('./controller.cjs'),panel=require('./panel.json');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const cfg={deadline:3000,nativeCap:480,seedWords:[381,1903,787],limit:360};
function grid(){
 const cells=[];for(const [r,roster] of panel.rosters.entries())for(const [j,seed] of panel.seeds.entries())for(const ref of panel.policyRefs)for(const seat of [0,1]){
  const ord=(r+j)%2,b={r,id:roster.id,seat,ref,seed,own:['1645','3154'][ord],lead:['1234','3456'][ord]};
  for(const arm of (r+j+seat)%2?['racer','actor']:['actor','racer'])cells.push({...b,arm});
 }return cells;
}
function make(c){
 const opp=panel.rosters[c.r].team,reg=c.seat?[opp,ours]:[ours,opp];
 return {reg,b:new sim.Battle({formatid:owner.format().id,seed:[381,c.seed,1903,c.seed*787%65536],send(){},p1:{name:c.seat?'Reference':'Practice',team:structuredClone(reg[0])},p2:{name:c.seat?'Practice':'Reference',team:structuredClone(reg[1])}})};
}
async function bot(i,kind){
 if(kind!=='independent')return ctl.start(i,kind);
 const w=new ClockWatchdog({policyModule:require.resolve('../../tools/recovery_campaign_policy.cjs')});await w.warm();
 return {journal:[],close:()=>w.close(),async choose(b,reg,rev,t,l){
  const z=await comparator({b,i,ownTeam:reg[i],revision:rev,watchdog:w,forecast:null,deadlineMs:3000,turnStart:t,legal:l,arm:'ref-independent'});this.journal.push(z.record);await w.drain();return z.choice;
 }};
}
function verify(record){
 const {b}=make(record.c);try{
  for(const s of record.steps){
   if(JSON.stringify(s.phase)!==JSON.stringify(b.sides.map(x=>x.requestState||'')))throw Error('Replay phase mismatch');
   for(const [i,c] of s.cmds.entries())if(c&&!b.choose('p'+(i+1),c))throw Error('Replay choice mismatch');
  }
  if(!b.ended||b.winner!==record.terminal.winner||b.turn!==record.terminal.turns||hash(publicLines(b))!==record.terminal.hash)throw Error('Independent deterministic replay differs');
 }finally{b.destroy();}
}
async function play(c){
 const start=performance.now(),{reg,b}=make(c),bots=[],decisions=[],steps=[];
 try{
  for(let i=0;i<2;i++)bots.push(await bot(i,i===c.seat?c.arm:c.ref));
  const setupMs=performance.now()-start;
  while(!b.ended&&steps.length<cfg.limit){
   const phase=b.sides.map(x=>x.requestState||''),cmds=[null,null];
   for(let i=0;i<2;i++){
    if(!phase[i])continue;const t=performance.now(),w=owner.clone(b);w.prng=new sim.PRNG([123,456,789,1011]);
    try{
     const l=arenaLegal(owner,w,i),own=i===c.seat;if(!l.length)throw Error('No native menu');
     if(phase[i]==='teampreview')cmds[i]='team '+(own?c.own:c.lead);
     else if(phase[i]==='switch'){const z=ruleCmd(w,i,l,board(publicLines(w)));cmds[i]=l.includes(z)?z:l[0];}
     else if(phase[i]==='move'){
      const input=[null,null];input[i]=reg[i];const z=await bots[i].choose(w,input,steps.length,t,l),r=bots[i].journal.at(-1);
      cmds[i]=z;const rawMs=performance.now()-t;if(!Number.isInteger(r.native_calls)||r.native_calls>480)throw Error('Invalid decision budget accounting');
      decisions.push({turn:b.turn,step:steps.length,seat:i,focal:own,choice:z,rawMs,firstMs:r.first_valid_ms??null,
       late:rawMs>=3000,fallback:!!r.generic_fallback,expired:!!r.expired,native:r.native_calls,lowerBound:!!r.cutoff_lower_bound||!!r.count_lower_bound,racer:r.racer??null});
     }else throw Error('Unsupported native request phase');
     if(!l.includes(cmds[i]))throw Error('Policy returned illegal command');
    }finally{w.destroy();}
   }
   for(const [i,z] of cmds.entries())if(z&&!b.choose('p'+(i+1),z))throw Error('Native rejected choice');
   steps.push({phase,cmds});
  }
  if(!b.ended)throw Error('Request limit reached, not terminal');
  const result={c,status:'complete',setupMs,elapsedMs:performance.now()-start,steps,decisions,terminal:{winner:b.winner,turns:b.turn,hash:hash(publicLines(b))}};
  verify(result);return result;
 }finally{b.destroy();await Promise.all(bots.map(a=>a.close()));}
}
async function main(){
 const [op,a,b,c]=process.argv.slice(2);if(op==='grid')return console.log(JSON.stringify(grid(),null,2));
 if(op==='verify'){verify(JSON.parse(fs.readFileSync(a)));return console.log('verified');}
 const g=grid();
 if(op==='demo'){const x=g.find(v=>v.arm==='racer'&&v.ref==='actor');return console.log(JSON.stringify(await play(x)));}
 if(op!=='shard'||+a<0||+a>=+b||!c)throw Error('shard START STRIDE DIR');
 fs.mkdirSync(c,{recursive:true});
 for(let i=+a;i<g.length;i+=+b){
  const dest=path.join(c,String(i).padStart(3,'0')+'.json'),fd=fs.openSync(dest+'.started','wx');fs.closeSync(fd);
  let r;try{r=await play(g[i]);}catch(e){r={c:g[i],status:'failed',reason:e.stack};}
  fs.writeFileSync(dest,JSON.stringify(r)+'\n',{flag:'wx'});console.error(i,r.status,r.terminal?.winner,r.decisions?.filter(d=>d.racer?.completed).length||0);
 }
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={verify,play,grid};
