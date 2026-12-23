'use strict';
// Development feasibility only. No public tournament teams in this script.
const fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks'),{createHash}=require('node:crypto');
const {owner,sim,step}=require('./strategy_eval.cjs'),{arenaLegal}=require('./recovery_menu.cjs');
const {publicLines,board,ruleCmd,previewCmd}=require('./offline_arena.cjs');
const {decide}=require('./oracle_teacher_v2.cjs'),stock=require('./recovery_slot_remap_bot.cjs');
const rows=require('../tests/fixtures/competitive/md-synthetic-v1.json').rosters;
const matches=[['commander-1','commander-2'],['tailwind-1','trick-room-2']],seeds=[32117,57791],arms=['actor','empirical','robust'];
const stamp=b=>createHash('sha256').update(JSON.stringify(publicLines(b))).digest('hex');
const challengeMatches=[['rain-2','snow-2'],['trick-room-1','defensive-3']],challengeSeeds=[49037,27011];
function create(k,focus,challenge=false){const regs=(challenge?challengeMatches:matches)[k].map(id=>rows.find(r=>r.id===id).team);if(focus)regs.reverse();const seed=(challenge?challengeSeeds:seeds)[k];
 const b=new sim.Battle({formatid:owner.format().id,seed:[113,seed,977,7619],send(){},p1:{name:focus?'Reference':'Focus',team:structuredClone(regs[0])},p2:{name:focus?'Focus':'Reference',team:structuredClone(regs[1])}});return {b,regs};}
async function game(k,focus,arm,challenge=false){
 const {b,regs}=create(k,focus,challenge),bot=await stock.start({'bot-side':focus?'opponent':'trainer'}),ref=challenge?await stock.start({'bot-side':focus?'trainer':'opponent'}):null,log=[],actions=[],cpu=process.cpuUsage();
 try{
  for(let rev=0;!b.ended&&rev<512;rev++){
   const cmds=[null,null],phase=b.sides.map(s=>s.requestState||'');
   // Don't commit ANY actual action until BOTH decisions are final.
   for(const i of [focus,1-focus]){
    const s=b.sides[i];if(!s.requestState)continue;
    const t=performance.now(),legal=arenaLegal(owner,b,i),pub=board(publicLines(b));
    if(!legal.length)throw Error('no native action');
    const incumbent=s.requestState==='teampreview'?previewCmd(b,i,pub):s.requestState==='switch'||i!==focus&&!challenge?ruleCmd(b,i,legal,pub):await (i===focus?bot:ref).choose(b,regs,rev,t,legal);
    if(i!==focus){cmds[i]=incumbent;continue;}
    const r=s.requestState==='move'?bot.journal.at(-1):null;
    const first=r?.first_valid_ms??(r?.generic_fallback?null:performance.now()-t);
    let d=null;if(arm!=='actor'&&performance.now()<t+3000)d=decide(b,i,legal,{actorChoice:incumbent,deadline:t+3000,maxNativeCalls:Math.max(0,480-(r?.native_calls||0)),maxTransitions:240,mode:arm,seed:3859+rev*443});
    const ms=performance.now()-t,tardy=ms>=3000;cmds[i]=d&&!tardy?d.choice:incumbent;
    if(!legal.includes(cmds[i]))throw Error('illegal accepted');
    log.push({turn:b.turn,rev,phase:phase[i],incumbent,choice:cmds[i],first_ms:first,use_ms:Math.min(3000,ms),return_ms:ms,actor_fallback:!!r?.generic_fallback,actor_calls:r?.native_calls||0,tardy,...(d?{oracle:{...d,grid:undefined}}:{})});
   }
   step(b,cmds);actions.push(cmds);
  }
  if(!b.ended)throw Error('incomplete');const h=stamp(b);const {b:v}=create(k,focus,challenge);try{for(const cmds of actions)step(v,cmds);if(!v.ended||h!==stamp(v)||v.winner!==b.winner)throw Error('replay failed');}finally{v.destroy();}
  let c=process.cpuUsage(cpu);return {k,match:(challenge?challengeMatches:matches)[k],focus,seed:(challenge?challengeSeeds:seeds)[k],...(challenge?{opposition:"shipped public actor",reference:ref.journal}:{}),arm,turns:b.turn,win:b.winner==='Focus'?1:b.winner?0:.5,verified:true,sha256:h,cpu_ms:(c.user+c.system)/1000,log,actions};
 }finally{b.destroy();await Promise.all([bot.close(),ref?.close()]);}
}
if(require.main===module)(async()=>{const [a,dir,suite]=process.argv.slice(2),challenge=suite==='challenge',index=Number(a);if(!arms.includes(arms[index])||!dir)throw Error('pass arm index (0..2) + output dir');for(let k=0;k<2;k++)for(let f=0;f<2;f++){const r=await game(k,f,arms[index],challenge);fs.writeFileSync(path.join(dir,(challenge?'challenge-':'synthetic-')+k+'-'+f+'-'+r.arm+'.json'),JSON.stringify(r),{flag:'wx'});console.log(r.arm,k,f,r.win,r.turns);}})().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={create,game};
