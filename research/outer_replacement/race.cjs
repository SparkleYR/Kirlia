'use strict';
const {performance}=require('node:perf_hooks'),{owner,sim,dex,rankPairs,step}=require('../../tools/strategy_eval.cjs'),{nativeLegal}=require('../../tools/practice_progress_policy.cjs'),{privateWorldBoard}=require('../../tools/recovery_actions.cjs'),{ruleCmd}=require('../../tools/offline_arena.cjs'),{hydrate,nativeCommand}=require('../replacement_lab/switch-worlds.cjs'),W=require('./worlds.cjs');
function select(b,i,style){const s=b.sides[i];if(!s.requestState)return null;const legal=nativeLegal(b,i);if(legal.length===1)return legal[0];if(s.requestState==='move'){const z=rankPairs(b,s,style).find(x=>legal.includes(x.choice));if(z)return z.choice;}return ruleCmd(b,i,legal,privateWorldBoard(b));}
const fam=n=>dex.toID(dex.species.get(n).baseSpecies),k=x=>x.map(fam).sort().join('|');
function rollout(root,cmd,identity,probe,check){const b=owner.clone(root);try{b.prng=new sim.PRNG([1127+83*identity,13513,4879+probe*17,53623]);step(b,[cmd,null]);let p=0,moves=0;
 while(!b.ended&&p<18&&moves<6){check();if(b.requestState==='move')moves++;step(b,[select(b,0,'heuristic'),select(b,1,probe?'defensive':'aggressive')]);p++;}
 return b.ended?(b.p1.name===b.winner?1:b.p2.name===b.winner?0:.5):null;}finally{b.destroy();}}
function runPolicy(q,arm,emit,opt){
 const cap=opt.maxChoose,deadline=performance.now()+Math.max(0,Math.min(opt.remainingMsAtDispatch??Infinity,opt.softMs)-35),stats={ids:null,planned:0,built:[],rolled:[],screened:[],both:[],unknownMax:null,errors:[],grid:[],conditionalDelta:null,unrestrictedUnknownDelta:[-1,1],eliminated:[],fullCompare:false,reason:null};let nodes=0;
 const sig=(reason,complete=false,i=q.anchor)=>{stats.reason=reason;const v={nodes,complete,actions:[{index:i}],reason,stats};emit(v);return v;};
 const check=()=>{if(performance.now()>=deadline)throw Error('soft deadline');};
 const orig=sim.Battle.prototype.choose;sim.Battle.prototype.choose=function(...x){check();if(nodes>=cap)throw Error('native cap');nodes++;opt.onNode?.();return orig.apply(this,x);};
 const all=new Map(),roots=[];
 try{
 const seen=Object.keys(q.sample.ledger.pokemon.opponent).map(fam),hidden=q.sample.opponent_preview.filter(v=>!seen.includes(fam(v))),sets=W.combo(hidden,4-seen.length);stats.ids=sets.map(k);if(![1,3,6].includes(sets.length))return sig('unsupported identity count');
 const u=W.unit([[q.ctx.seat,q.ctx.public_prefix,q.ctx.own_registration.map(m=>dex.toID(m.species))],'bench']),a=Math.floor(u*sets.length),b=(a+Math.max(1,Math.floor(sets.length/2)))%sets.length;
 const indices=arm==='fixed'?[...new Set([a,b])]:[...new Set([a,b,...sets.map((_,i)=>i)])];stats.planned=indices.length;
 for(const j of indices){check();const w=W.create({dex,ctx:q.ctx,sample:q.sample,deadline,reserveIndex:j});if(w.reason){stats.errors.push([j,w.reason]);continue;}const max=Math.max(...w.sources.flatMap(s=>s.unknown));stats.unknownMax=Math.max(stats.unknownMax??0,max);
 if(w.scenarios.some(sc=>sc.allow_mega.opponent&&[...sc.opponent,...sc.bench.opponent].some(m=>dex.items.get(m.item).megaStone?.[dex.species.get(m.species).name]))){stats.errors.push([j,'unresolved impending Mega']);continue;}stats.built.push(j);all.set(j,w);}
 sig('identity preparation');if(!all.size)return sig('no build-complete identities');
 let cand=q.candidates.map((_,i)=>i).filter(i=>i!==q.anchor),strict=new Map(cand.map(i=>[i,new Set()])),delta=new Map(cand.map(i=>[i,[]]));
 for(let probe=0;probe<2;probe++)for(const [j,w] of all){
  check();if(!cand.length)return sig('all alternatives eliminated by paired evidence',true);
  // Each selected identity has two paired build/reply probes. In fixed mode with two different identities, first probe is one build per identity; the second is a conditional confirmation only.
  let root;try{root=hydrate(w.scenarios[probe],w.ledger,q.force,j*2+probe);}catch(e){stats.errors.push([j,'native hydration: '+e.message]);return sig('reserve world could not hydrate');}roots.push(root);
  const cmds=q.candidates.map(c=>nativeCommand(root,c));if(new Set(cmds).size!==cmds.length)return sig('duplicate mapped switch');
  const vals={};vals[q.anchor]=rollout(root,cmds[q.anchor],j,probe,check);for(const i of cand)vals[i]=rollout(root,cmds[i],j,probe,check);
  stats.rolled.push([j,probe]);stats.grid.push({j,probe,vals});
  cand=cand.filter(i=>{const v=vals[i],base=vals[q.anchor];if(v===null||base===null||v<base){stats.eliminated.push([j,probe,i,v===null||base===null?'censored':'inferior']);return false;}delta.get(i).push(v-base);if(v>base)strict.get(i).add(j);return true;});if(!probe)stats.screened.push(j);else stats.both.push(j);sig('paired terminal cells');
 }
 stats.fullCompare=all.size===sets.length&&stats.both.length===sets.length;
 if(!stats.fullCompare)return sig('uncovered public identities or incomplete builds',true);
 if(!cand.length)return sig('all alternatives eliminated',true);stats.conditionalDelta=Object.fromEntries(cand.map(i=>[i,[Math.min(...delta.get(i)),Math.max(...delta.get(i))]]));
 if(stats.unknownMax>.30)return sig('member unknown screen exceeds bound',true);
 const win=cand.filter(i=>strict.get(i).size===sets.length).sort((a,b)=>delta.get(b).reduce((x,y)=>x+y,0)-delta.get(a).reduce((x,y)=>x+y,0)||a-b)[0];
 return sig(win===undefined?'no strict sampled support':'strict sampled identity support',true,win??q.anchor);
 }catch(e){return sig('halted: '+e.message);}finally{sim.Battle.prototype.choose=orig;roots.forEach(b=>b.destroy());}
}
module.exports={runPolicy};
