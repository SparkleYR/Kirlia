'use strict';
// Offline open-information synthetic endgames. No use in live capture or competition.
const {performance}=require('node:perf_hooks');
const crypto=require('node:crypto');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {createPosition,analyzeLive}=require('../src/python/kirlia/simulator/live-model.cjs');
const actor=require('../src/python/kirlia/simulator/md_actions.cjs');
const frozen=require('../src/python/kirlia/resources/md-manual-actor.json');
const owner=new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');
const mon=(species, ability,moves, nature='Serious',evs={})=>({species,ability,moves,nature,evs});
const garchomp=mon('garchomp','roughskin',['dragonclaw','earthquake','protect'],'Jolly',{spe:32,atk:32});
const heatran=mon('heatran','flashfire',['heatwave','earthpower','protect'],'Modest',{spa:32,hp:32});
const primarina=mon('primarina','liquidvoice',['hypervoice','moonblast','protect'],'Modest',{spa:32,hp:32});
const rillaboom=mon('rillaboom','grassysurge',['woodhammer','highhorsepower','protect'],'Adamant',{atk:32,hp:32});
// v1 rejected two sealed cases: Knock Off is unavailable in M-D.
// --original reproduces v1; --repair-fixture runs only previously refused
// cases. Default uses the corrected fixture and full sample, with the
// legal equivalent Dark STAB Throat Chop, never reruns successful cases.
const repairOnly=process.argv.includes('--repair-fixture');
const repaired=!process.argv.includes('--original');
const incineroar=mon('incineroar','intimidate',['flareblitz',repaired?'throatchop':'knockoff','protect']);
const pelipper=mon('pelipper','drizzle',['hurricane','weatherball','protect']);
const fixtures=[
 ['dev-1','development',[garchomp],[heatran],[.3],[1]],
 ['dev-2','development',[primarina],[rillaboom],[1],[.35]],
 ['held-1','holdout',[heatran],[primarina],[1],[.35]],
 ['held-2','holdout',[garchomp],[rillaboom],[.45],[.6]],
 ['held-3','holdout',[pelipper],[incineroar],[.4],[.7]],
 ['held-4','holdout',[incineroar],[garchomp,primarina],[1],[.2,.2]],
];
const config={fixtures,train:[831,1947,3631],evaluate:[60001,60013,60029,60037,60041,60077],turns:18,maxPairs:process.argv.includes('--expanded-pairs')?200:36};
const hash=crypto.createHash('sha256').update(JSON.stringify(config)).digest('hex');
function seeded(seed,k){return [(seed*3+17)%65536,(seed*5+31)%65536,(seed*11+k)%65536,(seed*13+73)%65536];}
function make(fixture,swap=false){
 const [id,split,a,b,ah,bh]=fixture;
 const ledger={turn:5,pokemon:{own:{},opponent:{}}};
 const scenario={own:swap?b:a,opponent:swap?a:b,known_four:{own:true,opponent:true},use_actor:true,allow_mega:{own:false,opponent:false}};
 for(const [k,rows,hps] of [['own',scenario.own,swap?bh:ah],['opponent',scenario.opponent,swap?ah:bh]]) {
  rows.forEach((m,i)=>ledger.pokemon[k][m.species]={hp:hps[i],active_turns:2,was_active:true});
 }
 return {scenario,ledger};
}
function actorChoice(battle,side,seed,i){
 const rng=actor.stream(seed*97+battle.turn*701+i*19);
 return actor.command(battle,side,rng,actor.style(rng),{policy:frozen,sample:false,changed:0,decisions:0});
}
function rollout(root,initial,seed,focus,otherCommand=null,randomReply=false){
 let b=owner.clone(root), count=0;
 try {
  // Unrelated rollout seeds; never reuse a sampled RNG as an evaluation RNG.
  b.prng=new owner.sim.PRNG(seeded(seed,0));
  while(!b.ended && b.turn<root.turn+config.turns && count<2*config.turns+12) {
   const commands=b.sides.map((side,i)=>{
    if(!side.requestState)return null;
    if(count===0 && i===focus)return initial;
    if(count===0 && otherCommand!==null)return otherCommand;
    if(randomReply && count===0 && i!==focus){
      const legal=owner.legal(b,i);return legal[seed%legal.length];
    }
    return actorChoice(b,side,seed,i===focus?0:1);
   });
   const pending=b.sides.map(s=>Boolean(s.requestState));
   for(let i=0;i<2;i++)if(pending[i] && !b.choose(b.sides[i].id,commands[i]))throw Error('Illegal rollout command: '+commands[i]);
   count++;
  }
  return {outcome:b.ended?(b.winner===b.sides[focus].name?1:b.winner?-1:0):null,nodes:count};
 } finally {b.destroy();}
}
function choose(root,focus){
 const rows=owner.legal(root,focus),columns=owner.legal(root,1-focus);
 if(rows.length*columns.length>config.maxPairs)throw Error('Tractable pair limit exceeded: '+rows.length+'x'+columns.length);
 const out=[];let nodes=0;
 for(const cmd of rows){
  let win=0,draw=0,loss=0,censored=0;
  for(const reply of columns)for(const seed of config.train){
   const r=rollout(root,cmd,seed,focus,reply);nodes+=r.nodes;
   if(r.outcome===null)censored++;else if(r.outcome===1)win++;else if(r.outcome===0)draw++;else loss++;
  }
  out.push({cmd,win,draw,loss,censored,nodes});
 }
 // Use pessimistic/optimistic terminal win utility intervals; censored runs
 // are not known draws. Maximize conservative lower bound; prefer informative
 // estimates on a tie. No extra HP bonus or knowledge of evaluation seeds.
 out.sort((a,b)=>(b.win-b.loss-b.censored)-(a.win-a.loss-a.censored)||a.censored-b.censored||a.cmd.localeCompare(b.cmd));
 return {command:out[0].cmd,table:out,nodes};
}
function run(f,swap){
 const {scenario,ledger}=make(f,swap),focus=swap?1:0;
 const {scenario:canonical,ledger:canonicalLedger}=make(f,false);
 const root=createPosition(owner,scenario,ledger);
 const baselineStart=performance.now();
 let baseline;
 try {
  baseline=analyzeLive(owner,{scenarios:[canonical],ledger:canonicalLedger,depth:2});
  const command=baseline.recommendations[0].choice;
  // Identical canonical slot ordering after swap; validate on the swapped board.
  if(!owner.legal(root,focus).includes(command))throw Error('Baseline choice not legal: '+command);
  const baselineMs=performance.now()-baselineStart;
  const t=performance.now(),candidate=choose(root,focus),candidateMs=performance.now()-t;
  const evaluations=config.evaluate.flatMap(seed=>[false,true].map(randomReply=>({seed,reply:randomReply?'uniform-legal-initial':'frozen-actor',
   baseline:rollout(root,command,seed,focus,null,randomReply),
   terminal:rollout(root,candidate.command,seed,focus,null,randomReply)})));
  return {id:f[0],split:f[1],swap,baseline:{command,ms:baselineMs,search:baseline.search},terminal:{...candidate,ms:candidateMs},evaluations};
 } finally {root.destroy();}
}
function reviewKnownEndgame({scenario,ledger}){
 if(!scenario?.known_four?.own || !scenario.known_four.opponent)
   throw Error('Postgame review requires both fours and remaining sets to be known.');
 for(const key of ['own','opponent']){
   const live=[...scenario[key],...(scenario.bench?.[key]||[])];
   const lost=Object.values(ledger?.pokemon?.[key]||{}).filter(p=>p.fainted).length;
   if(live.length+lost!==4 || live.some(m=>!m.moves?.length ||
       ledger?.pokemon?.[key]?.[m.species]?.hp==null))
     throw Error('Unaccounted reserves, moves or HP: '+key);
 }
 const b=createPosition(owner,scenario,ledger);
 try {
   const result=choose(b,0);
   return {mode:'experimental offline terminal review',...result,
     utility:'Uniform legal opposing first replies; frozen-policy continuation. Censored results are bounded, not draws.'};
 }finally{b.destroy()}
}
if(require.main===module){
 if(process.argv.includes('--position')){
   const file=process.argv[process.argv.indexOf('--position')+1];
   console.log(JSON.stringify(reviewKnownEndgame(JSON.parse(require('node:fs').readFileSync(file,'utf8'))),null,2));
 }
 else if(process.argv.includes('--manifest'))console.log(JSON.stringify({hash,config},null,2));
 else {
  console.log(JSON.stringify({manifest_sha256:hash,limits:'open-information synthetic, unequal compute; no reuse evaluation seeds, censor separately'}));
  for(const f of fixtures.filter(f=>repairOnly?['held-3','held-4'].includes(f[0]):process.argv.includes('--dev')?f[1]==='development':f[1]==='holdout')){
   for(const swap of [false,true]){
    try{console.log(JSON.stringify(run(f,swap)));}
    catch(error){
     const refused=String(error).includes('Tractable pair limit exceeded');
     console.log(JSON.stringify({id:f[0],split:f[1],swap,status:refused?'budget-refusal':'error',error:String(error)}));
     if(!refused)process.exitCode=1;
    }
   }
  }
 }
}
module.exports={config,hash,make,rollout,choose,run,reviewKnownEndgame};
