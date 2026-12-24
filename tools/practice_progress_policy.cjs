'use strict';
// Standalone simulated practice only. No real battle object, OCR, remote state,
// or remote RNG enters this worker: rebuild one explicitly hypothetical world.
const {performance}=require('node:perf_hooks');
const {runPolicy:seed}=require('./recovery_actor_policy.cjs');
const {value}=require('../src/python/kirlia/simulator/live-model.cjs');
const {createPosition}=require('./practice_native_position.cjs');
const {owner,sim,rankPairs}=require('./strategy_eval.cjs');
const {actions,key,menuMap,privateWorldBoard}=require('./recovery_actions.cjs');
const {ruleCmd}=require('./offline_arena.cjs');
const G=new Set('protect detect spikyshield kingsshield silktrap banefulbunker burningbulwark obstruct endure'.split(' '));
const real=m=>!!m&&m.hp>0&&!m.fainted&&!m.volatiles?.commanding;
function gate(req,slate){
 const a=slate?.[0];if(!a?.length)return [];
 const L=req.ledger,S=req.scenarios[0],foes=S.opponent.map(m=>L.pokemon.opponent[m.species]).filter(Boolean);
 const why=[];
 if(a.some(x=>G.has(x.move)))why.push('actor-guard');
 if(foes.some(m=>m.hp>0&&m.hp<=.16))why.push('opponent-in-finishing-range');
 if(Object.keys(L.interactions||{}).length)why.push('commander');
 if(S.own.some(m=>(L.pokemon.own[m.species]?.hp??1)<=.22))why.push('endangered-active');
 return why;
}
function nativeLegal(b,i){
 const side=b.sides[i];if(!side.requestState)return [];
 const all=owner.legal(b,i);
 // Don't mistake the occupied Commander passenger slot for a pointer to its
 // host. New candidates prefer a direct pointer; keep the actor's genuine
 // command as incumbent below (native retargeting can hit the host).
 const valid=all.filter(c=>c.split(', ').every(p=>{const loc=/^move \d+ (-?[12])(?: |$)/.exec(p);
  return !loc||real((+loc[1]>0?side.foe:side).active[Math.abs(+loc[1])-1]);}));
 return valid.length?valid:all;
}
function options(b,i,legal){
 const s=b.sides[i],set=new Set(legal),pub=privateWorldBoard(b);
 const independent=rankPairs(b,s,'heuristic').map(x=>x.choice).filter(c=>set.has(c));
 const basic=ruleCmd(b,i,legal,pub);
 const order=[...new Set([...independent,basic,...legal])];const cache=new Map();
 const tags=c=>{if(cache.has(c))return cache.get(c);
  const a=actions(s,c,pub)||[],foe=s.foe.active,protectedActors=[],targeted=new Set();
  let hit=0,cleanup=false,reset=false,pivot=false;
  for(const x of a){
   if(x.kind==='switch'){pivot=true;continue;}
   const m=b.dex.moves.get(x.move);
   if(G.has(m.id))protectedActors.push(x.actor);
   if(m.id==='haze')reset=true;
   if(m.category==='Status'||x.target_side==='ally')continue;
   const reach=x.target?foe.filter(f=>f?.species.id===x.target):foe;
   for(const f of reach.filter(real)){hit++;targeted.add(f.species.id);if(f.hp/f.maxhp<=.16)cleanup=true;}
  }
  const tags={hit,cleanup,reset,pivot,guard:protectedActors.length,targets:[...targeted].sort().join(',')};cache.set(c,tags);return tags;
 };
 return {order,basic,tags};
}
function nominees(b,i,legal,actorOnly,foe=false){
 const o=options(b,i,legal),out=[];const add=c=>{if(c&&legal.includes(c)&&!out.includes(c))out.push(c);};
 add(actorOnly);add(o.order[0]);add(o.basic);
 const opposing=b.sides[i].foe.active.filter(real);
 const boosted=opposing.some(f=>Object.values(f.boosts).some(n=>n>=2));
 if(boosted)add(o.order.find(c=>o.tags(c).reset));
 if(opposing.some(f=>f.hp/f.maxhp<=.16))add(o.order.find(c=>o.tags(c).cleanup&&!o.tags(c).guard));
 add(o.order.find(c=>!o.tags(c).guard&&o.tags(c).hit));
 if(foe){add(o.order.find(c=>o.tags(c).guard&&o.tags(c).hit));add(o.order.find(c=>o.tags(c).pivot));}
 else {add(o.order.find(c=>o.tags(c).pivot&&o.tags(c).hit));add(o.order.find(c=>o.tags(c).guard&&o.tags(c).hit));}
 return out.slice(0,foe?3:4);
}
function next(b,i,style){
 const s=b.sides[i];if(!s.requestState)return null;
 const l=nativeLegal(b,i);if(!l.length)throw Error('Missing native continuation');
 if(l.length===1)return l[0];
 if(s.requestState==='move'){
  const z=rankPairs(b,s,style).find(x=>l.includes(x.choice));if(z)return z.choice;
 }
 return ruleCmd(b,i,l,privateWorldBoard(b));
}
function play(b,pair){
 const pending=b.sides.map(s=>!!s.requestState);
 for(const [i,cmd] of pair.entries())if(pending[i]&&(!cmd||!b.choose('p'+(i+1),cmd)))throw Error('Rejected private counterfactual command');
}
function cells(b,rows,cols,knownFour,opt){
 const terminal=knownFour.own&&knownFour.opponent&&b.sides.every(s=>s.pokemon.filter(m=>!m.fainted).length<=2)&&b.sides.some(s=>s.active.filter(real).length===1);
 const n=opt.seeds??(terminal?2:3),stats=rows.map(()=>[]),traces=rows.map(()=>[]);let transitions=0;
 // Matched simulator draws, reply, policy and depth for EVERY root action.
 // Scores are never compared if any row cannot reach the same move horizon.
 for(let k=0;k<n;k++)for(const r of cols)for(const [j,c] of rows.entries()){
  opt.check();const x=owner.clone(b);
  try{
   x.prng=new sim.PRNG([1251+11*k,2917+139*k,5209+503*k,8001+269*k]);
   play(x,[c,r]);transitions++;
   let decisions=0,extra=0;
   while(!x.ended&&decisions<(terminal?10:1)){
    opt.check();if(++extra>(terminal?28:8))return null;
    const move=x.sides.some(s=>s.requestState==='move');
    const reply=x.sides.map((_,i)=>next(x,i,k%2?'aggressive':'heuristic'));play(x,reply);transitions++;if(move)decisions++;
   }
   // Never reward a move for merely delaying a forced loss. With fully
   // accounted-for small endgames, every continuation must finish; if one
   // does not, abstain rather than comparing a terminal loss to a horizon.
   if(terminal&&!x.ended)return null;
   const v=terminal?(x.winner===x.p1.name?1:x.winner===x.p2.name?-1:0):value(x,knownFour);if(!Number.isFinite(v))throw Error('Nonfinite continuation');
   stats[j].push(v);traces[j].push(x.ended&&(x.winner===x.p1.name?knownFour.opponent:knownFour.own)?x.winner===x.p1.name?1:-1:0);
  }finally{x.destroy();}
 }
 const util=a=>.80*a.reduce((s,v)=>s+v,0)/a.length+.20*Math.min(...a);
 const u=stats.map(terminal?(a=>a.reduce((s,v)=>s+v,0)/a.length):util);let best=0;
 // Compare against the actor, not against a score threshold inferred from a
 // specific battle. Tiny evaluator differences don't warrant overriding it.
 for(let i=1;i<u.length;i++)if(u[i]>u[best]+1e-9&&u[i]>u[0]+(terminal?1e-9:.18))best=i;
 return {best,delta:u[best]-u[0],rows:rows.length,replies:cols.length,seeds:n,cells:n*rows.length*cols.length,transitions,criterion:terminal?'completed-outcomes':'matched-two-turn-utility',
  terminal_counts:traces.map(a=>[a.filter(v=>v>0).length,a.filter(v=>v<0).length])};
}
function runPolicy(req,arm,emit=()=>{},opt={}){
 if(arm!=='recovery-seed')throw Error('Tactical challenger requires simulator-only actor mode');
 const start=performance.now(),stop=start+Math.max(0,Math.min(opt.softMs??2800,opt.remainingMsAtDispatch??3000)-40);
 const early=seed(req,arm,emit,opt),slate=early?.actions?.[0]?.slate;
 if(!slate?.length||!early.complete||req.verification_unsupported)return {...early,reason:'retain public actor'};
 const triggers=gate(req,slate);if(!triggers.length)return early;
 let nodes=early.nodes??0;const prior=sim.Battle.prototype.choose,cap=opt.maxChoose??480,limit=Error('budget'),late=Error('clock');
 const check=()=>{if(performance.now()>=stop)throw late;};
 sim.Battle.prototype.choose=function(...a){check();if(nodes>=cap)throw limit;nodes++;opt.onNode?.();return prior.apply(this,a);};
 let b;try{
  check();const s=req.scenarios[0];b=createPosition(owner,s,req.ledger);
  const own=nativeLegal(b,0),foe=nativeLegal(b,1),pub=privateWorldBoard(b),m=menuMap(b.p1,owner.legal(b,0),pub),cmd=m.get(key(slate[0]));
  if(!cmd||!foe.length)return {...early,nodes,reason:'incompatible actor incumbent'};
  const rows=[...new Set([cmd,...nominees(b,0,own,cmd)])].slice(0,4),cols=nominees(b,1,foe,null,true);
  if(rows.length<2||!cols.length)return {...early,nodes,reason:'no competing plan'};
  const out=cells(b,rows,cols,s.known_four,{check});check();
  if(!out)return {...early,nodes,reason:'unresolved continuation: retained actor'};
  const a=actions(b.p1,rows[out.best],pub);
  if(!a)return {...early,nodes,reason:'unmapped challenger'};
  const result={stage:'progress-grid',nodes,complete:true,reason:'complete matched two-turn comparison',actions:[{slate:[a],compared_against:slate[0]}],
   progress:{...out,triggers,changed:!!out.best}};
  emit(result);return result;
 }catch(e){if(e!==late&&e!==limit)throw e;return {...early,nodes,reason:e===late?'retained actor at soft deadline':'retained actor at native ceiling'};}
 finally{if(b)b.destroy();sim.Battle.prototype.choose=prior;}
}
module.exports={runPolicy,nativeLegal,gate,nominees,cells};
