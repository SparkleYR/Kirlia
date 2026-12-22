'use strict';
// Open-sheet offline experiment. Only actual positions reached in fresh local
// simulator battles on the supplied tournament composition panel are eligible.
const fs=require('node:fs'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,ours,rankPairs,step}=require('./strategy_eval.cjs');
const {value}=require('../src/python/kirlia/simulator/live-model.cjs');
const {occupied}=require('./practice_terminal_ties.cjs');
const cfg={discovery:[41011,41017,41023,41039],train:[29021,29023],evaluate:[57037,57041,57047,57059],seats:[1,2],
 cap:144,deadline:5000,maxContinuations:24,depth:8,shortlist:3,positionsPerSeat:1,discoveryTurns:35};
const seed=s=>[s%65536,(s*17+11)%65536,(s*37+7)%65536,(s*71+41)%65536];
const living=s=>s.pokemon.filter(m=>!m.fainted&&m.hp);
function ranked(b,i,styles=['heuristic','defensive','aggressive'],max=cfg.shortlist){
 const s=b.sides[i],legal=owner.legal(b,i);
 if(!legal.length)return [];
 if(s.requestState!=='move')return legal.slice(0,max);
 const usable=legal.filter(c=>occupied(c,b,i));const actions=usable.length?usable:legal;
 const allowed=new Set(actions),rows=[];
 for(const style of styles){const best=rankPairs(b,s,style).find(r=>allowed.has(r.choice));if(best&&!rows.includes(best.choice))rows.push(best.choice);}
 for(const r of rankPairs(b,s,'heuristic'))if(allowed.has(r.choice)&&!rows.includes(r.choice)&&rows.length<max)rows.push(r.choice);
 return [...rows,...actions.filter(c=>!rows.includes(c))].slice(0,max);
}
function normal(b,i,style='heuristic'){
 const s=b.sides[i];if(!s.requestState)return null;
 // Restrict expensive enumeration to root. Native choose validates every
 // generated command. Forced switches use native default on both arms.
 if(s.requestState!=='move')return 'default';
 return rankPairs(b,s,style)[0]?.choice||'default';
}
function advance(b,pair){
 const pending=b.sides.map(s=>Boolean(s.requestState));
 for(let i=0;i<2;i++)if(pending[i]&&!b.choose(b.sides[i].id,pair[i])&&!b.choose(b.sides[i].id,'default'))throw Error('No legal fallback');
}
function discover(row,seat,n){
 const swapped=seat===2,teams=swapped?[row.team,ours]:[ours,row.team];
 const b=new sim.Battle({formatid:'gen9championsvgc2026regmd',seed:seed(n),send(){},p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])}});
 try{
  step(b,(swapped?[row.lead,'3614']:['3614',row.lead]).map(x=>'team '+x));
  for(let count=0;!b.ended&&b.turn<=cfg.discoveryTurns&&count<3*cfg.discoveryTurns;count++){
   if(b.requestState==='move'&&Math.max(...b.sides.map(s=>living(s).length))<=2&&b.turn>=4)
    return owner.clone(b);
   advance(b,b.sides.map((s,i)=>normal(b,i,['heuristic','defensive','aggressive'][(n+b.turn)%3])));
  }
  return null;
 }finally{b.destroy();}
}
function terminal(b,focus){return b.ended?(b.winner===b.sides[focus].name?1:b.winner?-1:0):null;}
function rollout(root,focus,action,reply,n,depth,style='heuristic'){
 let b=owner.clone(root),steps=0;
 try{
  b.prng=new sim.PRNG(seed(n));
  while(!b.ended&&steps<depth){
   const pair=!steps?(focus?[reply,action]:[action,reply]):b.sides.map((s,i)=>normal(b,i,i===focus?'heuristic':style));
   advance(b,pair);steps++;
  }
  const outcome=terminal(b,focus);
  const heuristic=outcome===null?Math.tanh(value(b,{own:true,opponent:true})*(focus?-1:1)/3):outcome;
  return {outcome,heuristic,steps};
 }finally{b.destroy();}
}
function scoreCells(cells){
 const replies=cells.map(r=>r.reduce((x,y)=>x+y,0)/r.length);
 return .6*replies.reduce((x,y)=>x+y,0)/replies.length+.4*Math.min(...replies);
}
function select(root,focus,arm,now=()=>performance.now()){
 const start=now(),own=ranked(root,focus),foes=ranked(root,1-focus);
 const cells=own.map(()=>foes.map(()=>[]));let nodes=0,censored=0,terminalSamples=0;
 const depth=arm==='terminal'?cfg.depth:1;
 // A whole iteration allocates identical per-cell work, including the
 // baseline's additional shallow samples. Partial iterations never rank.
 let incumbent=own[0],valid=false,tied=0,cutoff=false,rounds=0;
 for(let k=0;k<Math.floor(cfg.cap/(own.length*foes.length*depth));k++){
  const batch=own.map(()=>foes.map(()=>null));
  for(let i=0;i<own.length;i++)for(let j=0;j<foes.length;j++){
   if(now()-start>=cfg.deadline){cutoff=true;break;}
   const result=rollout(root,focus,own[i],foes[j],cfg.train[k%cfg.train.length]+Math.floor(k/cfg.train.length)*19,depth);
   nodes+=result.steps;terminalSamples+=Number(result.outcome!==null);
   if(result.outcome===null)censored++;
   batch[i][j]=arm==='terminal'?(result.outcome??0):result.heuristic;
  }
  if(batch.some(r=>r.includes(null))||now()-start>=cfg.deadline){cutoff=true;break;}
  for(let i=0;i<own.length;i++)for(let j=0;j<foes.length;j++)cells[i][j].push(batch[i][j]);
  const scores=cells.map(scoreCells),max=Math.max(...scores),ties=scores.map((v,i)=>Math.abs(v-max)<1e-12?i:-1).filter(i=>i>=0);
  tied=ties.length;incumbent=own[ties[0]];valid=true;rounds++;
 }
 return {command:incumbent,nodes,elapsed_ms:now()-start,valid,cutoff,tied,rounds,censored,terminalSamples,own_candidates:own.length,foe_candidates:foes.length};
}
function experiment(panel){
 for(const row of panel.rosters)for(const seat of cfg.seats){
  const verdict=owner.team(row.team);if(!verdict.valid)throw Error(row.id+' unlawful roster');
  let selected=0;
  for(const n of cfg.discovery){
   const root=discover(row,seat,n);
   if(!root){console.log(JSON.stringify({roster:row.id,seat,discovery:n,status:'not_reached'}));continue;}
   try{
    const focus=seat-1,selection={};
    // Reverse evaluation order across seats; both get common continuation RNG.
    for(const arm of seat===1?['baseline','terminal']:['terminal','baseline'])selection[arm]=select(root,focus,arm);
    const replies=ranked(root,1-focus),outcomes=[];
    for(const [i,s] of cfg.evaluate.entries()){
     const reply=replies[i%replies.length],style=['heuristic','aggressive','defensive'][i%3];
     outcomes.push({seed:s,...Object.fromEntries(Object.entries(selection).map(([arm,r])=>[arm,rollout(root,focus,r.command,reply,s,cfg.maxContinuations,style).outcome]))});
    }
    console.log(JSON.stringify({roster:row.id,seat,discovery:n,status:'reached',turn:root.turn,living:root.sides.map(s=>living(s).length),selection,outcomes}));
   }finally{root.destroy();}
   if(++selected>=cfg.positionsPerSeat)break;
  }
 }
}
if(require.main===module){
 const raw=fs.readFileSync(process.argv[2]);
 console.log(JSON.stringify({contract:cfg,panel_sha256:crypto.createHash('sha256').update(raw).digest('hex'),source_sha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')}));
 experiment(JSON.parse(raw));
}
module.exports={cfg,discover,rollout,scoreCells,select,experiment};
