'use strict';
// Offline sandbox only. Compare *outcomes*, not the number of guards in a
// command. A fresh pair and a repeat attempt use the native per-user rolls.
const {personal}=require('../src/python/kirlia/simulator/single-protect.cjs');
const {nativeLegal}=require('./practice_progress_policy.cjs');
const {runWithNominees,race}=require('./practice_winpath_policy.cjs');
const {rankPairs}=require('./strategy_eval.cjs');
function nominees(b,anchor){
 const legal=nativeLegal(b,0),allowed=new Set(legal),side=b.p1;
 const tags=cmd=>cmd.split(', ').map((part,k)=>{
  const m=/^move (\d+)/.exec(part);
  if(!m)return null;
  const id=side.activeRequest.active[k]?.moves[+m[1]-1]?.id;
  return personal.has(id)?'guard':b.dex.moves.get(id).category!=='Status'?'hit':'other';
 });
 const rows=new Map(legal.map(c=>[c,tags(c)]));
 const clock=[b.field.pseudoWeather.trickroom,b.p2.sideConditions.tailwind].some(x=>x?.duration===1);
 if(!rows.has(anchor)||!rows.get(anchor).includes('guard')&&!clock)return [anchor];
 const order=[...new Set([...rankPairs(b,side,'aggressive').map(x=>x.choice).filter(c=>allowed.has(c)),...legal])];
 const pick=fn=>order.find(c=>fn(rows.get(c)));
 // One lane always remains the unchanged actor. Reserve both-guard and
 // offensive exits before doing any terminal rollout; never assign them a
 // win by fiat or erase a legal single/repeat guard from the acting menu.
 return [...new Set([anchor, clock?pick(t=>t.filter(x=>x==='guard').length===2):null,
  pick(t=>t.includes('hit')&&!t.includes('guard')),pick(t=>t.includes('guard')&&t.includes('hit')),
  clock?pick(t=>t.includes('guard')&&!t.includes('hit')):null].filter(Boolean))];
}
// Single-lane discovery under-samples a genuinely stochastic repeat (the
// first native draw usually fails). Never force a favorable draw: lanes are
// frozen before inspecting their outcomes, with disjoint confirmation seeds.
function lanes(block){
 const crypto=require('node:crypto');
 return Array.from({length:8},(_,n)=>{
  const d=crypto.createHash('sha256').update('kirlia-guard-grid-v1:'+block+':'+n).digest();
  return {seed:[0,2,4,6].map(i=>d.readUInt16BE(i)),own:['heuristic','aggressive'][n%2],
   opponent:['aggressive','heuristic','defensive'][n%3]};
 });
}
const screen=lanes('screen'),verify=lanes('confirm');
function guardRace(rows,anchor,probe,b){
 const repeat=rows.some(cmd=>cmd.split(', ').some((part,k)=>{
  const n=/^move (\d+)/.exec(part),m=b.p1.active[k];
  return n&&m?.volatiles.stall?.counter>=3&&personal.has(b.p1.activeRequest.active[k]?.moves[+n[1]-1]?.id);
 }));
 if(!repeat||rows.length===1)return race(rows,anchor,probe);
 const r={best:anchor,screened:0,confirmed:0,incomplete:0,baseline:[],alternative:[],exit:'no repeat gain in discovery'};
 const evals=(c,pack)=>pack.map(l=>{const x=probe(c,l);if(x===null)r.incomplete++;return x;});
 const base=evals(anchor,screen);r.screened+=screen.length;
 if(base.some(x=>x===null))return {...r,exit:'unfinished baseline'};
 if(base.every(x=>x===1))return {...r,exit:'baseline wins discovery'};
 let best=null,bestGain=0;
 for(const c of rows){if(c===anchor)continue;
  const alt=evals(c,screen);r.screened+=screen.length;
  if(alt.some(x=>x===null))continue;
  const gain=alt.reduce((v,x,i)=>v+x-base[i],0);
  if(gain>bestGain){best=c;bestGain=gain;}
 }
 if(!best)return r;
 for(const l of verify){
  const x=probe(anchor,l),y=probe(best,l);r.confirmed++;
  r.baseline.push(x);r.alternative.push(y);
  if(x===null||y===null){r.incomplete++;return {...r,exit:'unfinished confirmation'};}
  if(y<x)return {...r,exit:'adverse confirmation'};
 }
 if(r.alternative.filter((x,i)=>x>r.baseline[i]).length>=2)return {...r,best,exit:'paired terminal gain'};
 return {...r,exit:'insufficient confirmation'};
}
function relevant(req,base){
 const effects=[req?.ledger?.field?.trickroom,req?.ledger?.sides?.opponent?.tailwind].filter(Boolean);
 // A world hydrated at the low end of [1,4] is not evidence that waiting
 // one turn will remove the effect. Keep the actor if expiry is ambiguous.
 if(effects.some(e=>!Array.isArray(e.remaining)||e.remaining.length!==2||e.remaining[0]!==e.remaining[1]))return false;
 return base?.some(a=>personal.has(a.move))||effects.some(e=>e.remaining[0]===1);
}
const runPolicy=(req,arm,emit,opt)=>relevant(req,req?.incumbent)
 ?runWithNominees(nominees,req,arm,emit,opt,guardRace)
 :{complete:false,nodes:0,reason:'no guard or proven speed-control expiry'};

async function start(o){
 const bot=await require('./practice_winpath_bot.cjs').start(o,__filename,'guard-terminal-challenger',relevant);
 return {...bot,controller:'guard-terminal-challenger'};
}
module.exports={nominees,relevant,guardRace,runPolicy,start};
