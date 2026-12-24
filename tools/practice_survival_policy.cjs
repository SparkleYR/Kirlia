'use strict';
// Native, isolated offline-practice challenger. Every battle consulted here is
// reconstructed from an own sheet and spectator-visible observations. Never
// receives the actual opponent sheet, simulator RNG, or a game-client input.
const {performance}=require('node:perf_hooks');
const {createPosition}=require('./practice_native_position.cjs');
const {value}=require('../src/python/kirlia/simulator/live-model.cjs');
const {owner,sim,rankPairs}=require('./strategy_eval.cjs');
const {actions,key,menuMap,privateWorldBoard}=require('./recovery_actions.cjs');
const {nativeLegal}=require('./practice_progress_policy.cjs');
const {ruleCmd}=require('./offline_arena.cjs');
const GUARD=new Set('protect detect silktrap spikyshield kingsshield banefulbunker burningbulwark obstruct endure'.split(' '));
const spread=new Set(['allAdjacent','allAdjacentFoes','all']);
const alive=m=>m&&!m.fainted&&m.hp>0;
const entry=require('./practice_switch_entry.cjs');
function profile(b,i){
 const side=b.sides[i],legal=nativeLegal(b,i),set=new Set(legal);
 const ordered=kind=>rankPairs(b,side,kind).map(r=>r.choice).filter(c=>set.has(c));
 const ranked=[...new Set([...ordered('aggressive'),...legal])],def=[...new Set([...ordered('defensive'),...ranked])];
 const tags=new Map();
 function parts(c){if(tags.has(c))return tags.get(c);
  const p=c.split(', ').map((p,j)=>{
   const [kind,num,...rest]=p.split(' ');
   if(kind==='switch')return {pivot:true};if(kind!=='move')return {};
   const m=b.dex.moves.get(side.activeRequest.active[j].moves[+num-1].id);
   const attack=m.category!=='Status'&&!rest.some(x=>x==='-1'||x==='-2');
   return {attack,tempo:['tailwind','trickroom'].includes(m.id),spread:attack&&spread.has(m.target),guard:GUARD.has(m.id),screen:['wideguard','quickguard','followme','ragepowder'].includes(m.id),first:m.id==='fakeout'};
  });tags.set(c,p);return p;
 }
 return {legal,ranked,def,parts};
}
const uniq=a=>[...new Set(a.filter(Boolean))];
function replies(o){
 // Reserve a slot for two sources of simultaneous damage. A guard + attack
 // or single highest-ranked line does not cover a coordinated double spread.
 return uniq([o.ranked[0],o.ranked.find(c=>o.parts(c).every(x=>x.spread)),
   o.ranked.find(c=>o.parts(c).every(x=>x.attack)),
   ...[0,1].map(j=>o.ranked.find(c=>o.parts(c)[j].tempo&&o.parts(c)[1-j].attack)),
   o.def.find(c=>o.parts(c).some(x=>x.guard)&&o.parts(c).some(x=>x.attack))]);
}
function candidates(o,inc){
 const out=[inc,o.ranked[0]];
 for(let j=0;j<2;j++){
  out.push(o.def.find(c=>o.parts(c)[j].guard&&o.parts(c)[1-j].attack));
  out.push(o.def.find(c=>o.parts(c)[j].pivot&&o.parts(c)[1-j].attack));
 }
 out.push(o.def.find(c=>o.parts(c).some(x=>x.screen||x.first)&&o.parts(c).some(x=>x.attack&&!x.first)));
 return uniq(out);
}
function play(b,pair){const pending=b.sides.map(s=>!!s.requestState);
 for(let i=0;i<2;i++)if(pending[i]&&(!pair[i]||!b.choose(b.sides[i].id,pair[i])))throw Error('Invalid private survival cell');
}
const count=s=>s.pokemon.filter(alive).length;
function advance(b,row,col,seed,known,check){
 check();const x=owner.clone(b);try{
  x.prng=new sim.PRNG([1237,193+113*seed,593+31*seed,6221+79*seed]);
  const control=y=>[...(y.p2.sideConditions.tailwind?['tailwind']:[]),...(y.field.pseudoWeather.trickroom?['trickroom']:[])];
  const entrants=entry.entries(x.p1,row),initial=control(x),u=count(x.p1),v=count(x.p2),turn=x.turn;play(x,[row,col]);
  let n=0;
  function settle(){
   // U-turn, forced switches and faint replacements are NOT another turn.
   while(!x.ended&&x.sides.some(s=>s.requestState==='switch')){
    check();if(++n>8)throw Error('Unresolved private replacement sequence');
    const pub=privateWorldBoard(x);play(x,x.sides.map((s,i)=>{if(!s.requestState)return null;
     const legal=owner.legal(x,i);return ruleCmd(x,i,legal,pub);}));
   }
  }
  settle();
  if(!x.ended&&x.turn!==turn+1)throw Error('Incomplete private root turn');
  return {own:u-count(x.p1),foe:v-count(x.p2),entryKOs:entrants.filter(e=>!alive(e.mon)).length,newTempo:control(x).filter(e=>!initial.includes(e)),v:value(x,known),x:JSON.stringify(x.toJSON())};
 }finally{x.destroy();}
}
function follow(cell,known,check){
 check();const x=sim.Battle.fromJSON(cell.x);try{
  if(x.ended)return cell.v;
  const pair=x.sides.map((s,i)=>{
   if(!s.requestState)return null;const legal=nativeLegal(x,i),set=new Set(legal);
   return rankPairs(x,s,'heuristic').find(y=>set.has(y.choice))?.choice||ruleCmd(x,i,legal,privateWorldBoard(x));
  });play(x,pair);
  // Value at a switch prompt is not the end of the second turn (e.g. U-turn).
  let n=0;while(!x.ended&&x.sides.some(s=>s.requestState==='switch')){
   check();if(++n>8)throw Error('Unresolved private continuation replacements');
   const pub=privateWorldBoard(x);play(x,x.sides.map((s,i)=>s.requestState?ruleCmd(x,i,owner.legal(x,i),pub):null));
  }
  return value(x,known);
 }finally{x.destroy();}
}
function catastrophe(c){return c.own>=2&&c.own>c.foe;}
function mitigates(base,test){
 if(base.length!==test.length||!base.length)return false;
 // A benefit on one sampled reply cannot transfer a new double loss to a different reply.
 const sum=(a,fun)=>a.reduce((n,c)=>n+Number(fun(c)),0);
 return test.every((c,i)=>(!catastrophe(c)||catastrophe(base[i]))&&
  // Don't save HP by forgoing a KO that denied the opponent speed control.
  // The unseen backline also benefits from that control past our horizon.
  !(c.foe<base[i].foe&&(c.newTempo||[]).some(t=>!(base[i].newTempo||[]).includes(t))))&&
  sum(test,catastrophe)<sum(base,catastrophe)&&sum(test,c=>c.own)<=sum(base,c=>c.own);
}
function measure(b,cmd,known,check){
 const ours=profile(b,0),opp=profile(b,1),cols=replies(opp),rows=candidates(ours,cmd);
 if(cols.length===0||rows.length<2)return null;
 const branches=cols.flatMap(col=>[0,1].map(seed=>({col,seed})));
 const root=row=>branches.map(({col,seed})=>advance(b,row,col,seed,known,check));
 const base=root(cmd),bad=base.some(catastrophe);
 if(!bad)return {tested:branches.length,threat:false,best:cmd};
 // Only compare complete matched grids. Penalize an unanswered double KO, not
 // any faint in isolation. A sound trade or immediate win remains available.
 const summarize=z=>{const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const u=z.map(c=>c.v-.60*(c.own===2&&c.foe<2));return .65*mean(u)+.35*Math.min(...u);};
 const grid=rows.map((r,i)=>i?root(r):base);
 const rootScores=grid.map(summarize),order=rows.map((_,i)=>i).sort((j,k)=>rootScores[k]-rootScores[j]);
 const idx=order.find(i=>i&&mitigates(base,grid[i]));if(!idx||rootScores[idx]<=rootScores[0]+.15)return {tested:grid.length*branches.length,threat:true,best:cmd,rows:rows.length,replies:cols.length};
 const scores=[0,idx].map(i=>summarize(grid[i].map(c=>({...c,v:follow(c,known,check)}))));
 const better=scores[1]>scores[0]+.1;
 return {tested:(grid.length+2)*branches.length,threat:true,best:better?rows[idx]:cmd,rows:rows.length,replies:cols.length,
  root_delta:rootScores[idx]-rootScores[0],follow_delta:scores[1]-scores[0],baseline_unanswered_double:base.filter(c=>c.own===2&&c.foe<2).length,
  alternative_unanswered_double:grid[idx].filter(c=>c.own===2&&c.foe<2).length};
}
function runPolicy(req,arm,emit=()=>{},opt={}){
 const t=performance.now(),end=t+Math.max(0,Math.min(opt.remainingMsAtDispatch??3000,opt.softMs??2800)-80);
 const anchor=req.incumbent,s=req.scenarios[0];
 if(!['survival-verify','survival-pre-entry-ablation'].includes(arm)||!Array.isArray(anchor)||!anchor.length||req.verification_unsupported||req.ledger.turn<1||req.ledger.turn>3||s.own.length!==2||s.opponent.length!==2)return {complete:false,reason:'outside early survival scope'};
 const abstain=reason=>({complete:false,reason,nodes:n});
 let n=0,b;const old=sim.Battle.prototype.choose,stop=Error('bounded');
 const check=()=>{if(performance.now()>=end)throw stop;};
 sim.Battle.prototype.choose=function(...a){check();if(n>=opt.maxChoose)throw stop;n++;opt.onNode?.();return old.apply(this,a);};
 try{
  check();b=createPosition(owner,s,req.ledger);const pub=privateWorldBoard(b);
  const cmd=menuMap(b.p1,owner.legal(b,0),pub).get(key(anchor));if(!cmd)return abstain('unmapped or inapplicable');
  const r=measure(b,cmd,s.known_four,check);check();if(!r)return abstain('unmapped or inapplicable');
  if(arm==='survival-verify'&&r.best.split(', ').some(p=>p.startsWith('switch '))){
   const z=entry.review({b,cmd:r.best,actor:cmd,known:s.known_four,check,ours:profile(b,0),foe:profile(b,1),advance,follow});
   if(z){const {best,...facts}=z;r.entry_review={...facts,changed:best!==r.best};r.best=best;}
  }
  const selected=actions(b.p1,r.best,pub);if(!selected)return abstain('unmapped or inapplicable');
  const {best,...data}=r;
  const out={stage:'survival-grid',complete:true,nodes:n,reason:'matched survival comparison',actions:[{slate:[selected],compared_against:anchor}],progress:{...data,changed:best!==cmd,criterion:'early-survival'}};
  emit(out);return out;
 }catch(e){if(e===stop)return abstain('survival budget');throw e;}
 finally{b?.destroy();sim.Battle.prototype.choose=old;}
}
module.exports={runPolicy,profile,replies,candidates,measure,mitigates,advance,follow};
