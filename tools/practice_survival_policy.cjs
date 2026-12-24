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
const {replies,candidates,mitigates,survival}=require('../src/python/kirlia/simulator/survival-grid.cjs');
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
function measure(b,cmd,known,check){
 return survival({b,cmd,known,check,ours:profile(b,0),opp:profile(b,1),advance,follow});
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
