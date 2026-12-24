'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,ours}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {publicLines,board,ruleCmd}=require('../../tools/offline_arena.cjs'),{menuPub,buildSample}=require('../../tools/recovery_projection.cjs');
const {actions}=require('../../tools/recovery_actions.cjs'),{ClockWatchdog}=require('../../tools/clock_watchdog.cjs');
const {comparator}=require('../../tools/recovery_campaign.cjs'),stock=require('../../tools/recovery_slot_remap_bot.cjs');
const {makePublicContext}=require('../shared_student_v2/features.cjs'),{encodeContext,state}=require('../distillation_v2/encoder.cjs');
const {slateFromEncoded}=require('../shared_slate_v2/slate.cjs'),panel=require('./panel.json');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const now=()=>performance.now();
function grid(split){
 const out=[];for(const [r,roster] of panel.rosters.entries())if(!split||roster.split===split)for(const ref of ['actor','independent'])for(const variant of [0,1]){
  const ord=roster.order;out.push({r,id:roster.id,split:roster.split,ref,seat:roster.seat,variant,prefixSeed:roster.prefixSeed,firstTurn:roster.firstTurn,own:['1645','3154','2356'][ord],lead:['1234','1256','1235'][ord]});
 }return out;
}
function make(c){
 const opp=panel.rosters[c.r].variant[c.variant].team,reg=c.seat?[opp,ours]:[ours,opp];
 return {reg,b:new sim.Battle({formatid:owner.format().id,seed:[719,c.prefixSeed,2113,c.prefixSeed*133%65536],send(){},p1:{name:c.seat?'Reference':'Practice',team:structuredClone(reg[0])},p2:{name:c.seat?'Practice':'Reference',team:structuredClone(reg[1])}})};
}
async function bot(i,kind){
 if(kind==='actor')return stock.start({'bot-side':i?'opponent':'trainer'});
 const w=new ClockWatchdog({policyModule:require.resolve('../../tools/recovery_campaign_policy.cjs')});await w.warm();
 return {journal:[],close:()=>w.close(),async choose(b,reg,rev,t,l){
  const z=await comparator({b,i,ownTeam:reg[i],revision:rev,watchdog:w,forecast:null,deadlineMs:3000,turnStart:t,legal:l,arm:'ref-independent'});this.journal.push(z.record);await w.drain();return z.choice;
 }};
}
function setContinuationSeed(w,k){w.prng=new sim.PRNG([1423,k,2677,(k*293)%65536]);}
function resolve(b,phase,cmds){
 for(let i=0;i<2;i++)if(phase[i]&&(!cmds[i]||!b.choose(b.sides[i].id,cmds[i])))throw Error('Native rejects joint choice');
}
function phaseOf(b){return b.sides.map(s=>s.requestState||'');}
function verification(c,prefix,row){
 const {b}=make(c);
 try{
  for(const s of prefix){if(JSON.stringify(phaseOf(b))!==JSON.stringify(s.phase))throw Error('Prefix replay phase');resolve(b,s.phase,s.cmds);}
  setContinuationSeed(b,row.seed);
  for(const s of row.steps){if(JSON.stringify(phaseOf(b))!==JSON.stringify(s.phase))throw Error('Continuation replay phase');resolve(b,s.phase,s.cmds);}
  if(!b.ended||b.winner!==row.terminal.winner||b.turn!==row.terminal.turns||hash(publicLines(b))!==row.terminal.hash)throw Error('Replay terminal differs');
 }finally{b.destroy();}
}
async function nominate(w,i,reg,legal,anchor,t,revision,r,nominator){
 const soft=t+2850,rec={reason:null,native:r.native_calls,first_ms:r.first_valid_ms,elapsed:0,accepted:[]};
 const finish=()=>({...rec,elapsed:now()-t});
 nominator.invalidate(revision);
 if(r.generic_fallback||r.cutoff_lower_bound||r.native_calls>=470||now()>=soft){rec.reason='actor unavailable or no public candidate budget';return finish();}
 const lines=publicLines(w),ctx=makePublicContext(w.sides[i],reg[i],i,lines),v=encodeContext(w.dex,ctx,legal,anchor),slate=slateFromEncoded(v,anchor),pub=menuPub(w.sides[i],board(lines));
 const live=w.sides[i].active.filter(m=>m&&!m.fainted&&m.hp>0).length===1;
 const rows=slate.commands.map(cmd=>{const a=actions(w.sides[i],cmd,pub);return {cmd,actions:live&&a?.length===1?[{...a[0],slot:0}]:a};});
 if(rows.length<2||!rows[0].actions){rec.reason='insufficient native public slate';return finish();}
 const candidates=[rows[0]];
 for(const source of ['direct-pressure-priority','defensive-preservation','tempo-disruption','defensive-switch','remaining-pressure','v1-disagreement-query']){
  const j=slate.sources.indexOf(source);if(j<0||!rows[j].actions||candidates.some(x=>x.cmd===rows[j].cmd)||candidates.length>=3)continue;
  candidates.push({...rows[j],source});
 }
 if(candidates.length<2||now()>=soft){rec.reason='insufficient timely public alternatives';return finish();}
 // Freeze root candidates before inspecting even synthetic scenario outcomes.
 // Actual branch labels are collected even if the public rollouts abstain.
 rec.accepted=candidates.slice(1).map(({cmd,source})=>({cmd,source}));
 rec.publicKey=hash({ctx,candidates});
 const {sample,unsupported}=buildSample({b:w,i,ownTeam:reg[i],revision,lines});
 if(!sample||unsupported||now()+50>=soft){rec.reason=unsupported?'public native reconstruction unsupported':'public preparation deadline';return finish();}
 const result=await nominator.decide({request:{ctx,sample,candidates:candidates.map(c=>c.actions),anchor},arm:'public-expected-terminal',stateRevision:revision,decisionStartedAt:t,deadlineAt:soft,legal,fallback:anchor,options:{maxChoose:480-r.native_calls,softMs:Math.max(0,soft-now())},
  map(a){return a?.[0]?.slate?.[0]===anchor?anchor:null;},
  onIncumbent(e){if(nominator.isCurrent(revision)&&e.state_revision===revision&&e.incumbent.complete===true&&e.incumbent.stage==='public-expected-feature'&&now()<soft)rec.feature=e.incumbent.outcomeFeature;}});
 if(result.stale)throw Error('Stale expected feature');
 rec.native+=result.nodes_observed_at_cutoff??0;rec.lower_bound=!!result.node_count_lower_bound;rec.clock_timeout=!!result.timed_out;
 if(rec.native>480)throw Error('Public expected feature combined cap exceeded');
 if(now()>=t+3000)delete rec.feature;
 rec.reason=rec.feature?'complete public scenario feature':result.completion?.reason??result.reason;
 return finish();
}
async function play(c){
 const begin=now(),{b,reg}=make(c),prefix=[],prefixDecisions=[],nominationAttempts=[],branches=[],bots=[];
 let fork=null,nominator,revision=0;
 async function choosePair(x,nom=false){
  const phase=phaseOf(x),cmds=[null,null],decisions=[];let proposal=null;
  // Ask both policies before either native action is submitted.
  for(let i=0;i<2;i++){
   if(!phase[i])continue;
   const t=now(),w=owner.clone(x);w.prng=new sim.PRNG([123,456,789,1011]);
   try{
    const l=arenaLegal(owner,w,i),focal=i===c.seat;if(!l.length)throw Error('No native menu');
    if(phase[i]==='teampreview')cmds[i]='team '+(focal?c.own:c.lead);
    else if(phase[i]==='switch'){const z=ruleCmd(w,i,l,board(publicLines(w)));cmds[i]=l.includes(z)?z:l[0];}
    else if(phase[i]==='move'){
     const rv=++revision,dict=[null,null];dict[i]=reg[i];
     const z=await bots[i].choose(w,dict,rv,t,l),r=bots[i].journal.at(-1);
     cmds[i]=z;if(!Number.isInteger(r.native_calls)||r.native_calls>480)throw Error('Invalid native count');
     if(nom&&focal){
      try{proposal=await nominate(w,i,reg,l,z,t,rv,r,nominator);}
      catch(e){proposal={reason:'unsupported public reconstruction: '+String(e.message).slice(0,110),accepted:[],elapsed:now()-t,native:r.native_calls};}
      nominationAttempts.push({turn:x.turn,...proposal});
     }
     const elapsed=now()-t;
     decisions.push({turn:x.turn,seat:i,focal,choice:z,elapsed,first_ms:r.first_valid_ms??null,fallback:!!r.generic_fallback,late:elapsed>=3000,native:nom&&focal?proposal.native:r.native_calls,lower_bound:!!r.cutoff_lower_bound||!!r.count_lower_bound||(nom&&focal&&proposal.lower_bound)});
    }else throw Error('Unexpected request');
    if(!l.includes(cmds[i]))throw Error('Choice not native legal');
   }finally{w.destroy();}
  }
  return {phase,cmds,decisions,proposal};
 }
 try{
  for(let i=0;i<2;i++)bots.push(await bot(i,i===c.seat?'actor':c.ref));
  nominator=new ClockWatchdog({policyModule:require.resolve('./rollout.cjs')});await nominator.warm();
  const setupMs=now()-begin;
  while(!b.ended&&b.turn<=4&&prefix.length<40){
   const step=await choosePair(b,b.turn>=c.firstTurn);
   prefixDecisions.push(...step.decisions);
   if(step.proposal?.accepted?.length){fork={turn:b.turn,phase:step.phase,cmds:step.cmds,nomination:step.proposal};break;}
   resolve(b,step.phase,step.cmds);prefix.push({phase:step.phase,cmds:step.cmds});
  }
  if(!fork)return {c,status:'no-fork',setupMs,prefix,prefixDecisions,nominationAttempts,elapsed:now()-begin};
  const cand=[{cmd:fork.cmds[c.seat],source:'anchor'},...fork.nomination.accepted];
  for(const [j,seed] of panel.rosters[c.r].continuations.entries()){
   const order=(c.r+c.seat+c.variant+j)%2?[...cand].reverse():cand;
   for(const root of order){
    const w=owner.clone(b),row={candidate:root,seed,steps:[],decisions:[],status:'started'},start=now();setContinuationSeed(w,seed);
    try{
     const first=[...fork.cmds];first[c.seat]=root.cmd;resolve(w,fork.phase,first);row.steps.push({phase:fork.phase,cmds:first});
     while(!w.ended&&row.steps.length<360){
      const s=await choosePair(w,false);resolve(w,s.phase,s.cmds);row.steps.push({phase:s.phase,cmds:s.cmds});row.decisions.push(...s.decisions);
     }
     if(!w.ended)throw Error('Registered continuation request cap');
     row.terminal={winner:w.winner,turns:w.turn,hash:hash(publicLines(w))};verification(c,prefix,row);row.status='complete';
    }catch(e){row.status='failed';row.reason=e.stack;}
    finally{w.destroy();}
    row.elapsed=now()-start;branches.push(row);
   }
  }
  return {c,status:'fork',setupMs,prefix,prefixDecisions,nominationAttempts,fork,branches,elapsed:now()-begin};
 }finally{b.destroy();await Promise.allSettled([...bots.map(b=>b.close()),nominator?.close()]);}
}
async function main(){
 const [op,split,a,b,c]=process.argv.slice(2),g=grid(split);
 if(op==='grid')return console.log(JSON.stringify(g,null,2));
 if(op==='verify'){const r=JSON.parse(fs.readFileSync(split));for(const z of r.branches||[])if(z.status==='complete')verification(r.c,r.prefix,z);return console.log('verified');}
 if(op!=='shard'||!['fit','calibration','assessment'].includes(split)||+a<0||+a>=+b||!c)throw Error('shard SPLIT START STRIDE DIR');
 fs.mkdirSync(c,{recursive:true});
 for(let i=+a;i<g.length;i+=+b){
  const dest=path.join(c,String(i).padStart(3,'0')+'.json'),fd=fs.openSync(dest+'.started','wx');fs.closeSync(fd);let z;
  try{z=await play(g[i]);}catch(e){z={c:g[i],status:'failed',reason:e.stack};}
  fs.writeFileSync(dest,JSON.stringify(z)+'\n',{flag:'wx'});console.error(split,i,z.status,z.fork?.turn,z.branches?.length||0,z.nominationAttempts?.map(r=>r.reason).join('/'));
 }
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={grid,play,verification};
