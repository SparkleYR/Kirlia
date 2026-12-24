'use strict';
// Entire worker is data-only: no running real Battle, real opponent request/party or command.
const {performance}=require('node:perf_hooks'),{owner,sim,dex,rankPairs,step}=require('../../tools/strategy_eval.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs'),{nativeLegal}=require('../../tools/practice_progress_policy.cjs'),{privateWorldBoard}=require('../../tools/recovery_actions.cjs'),{ruleCmd}=require('../../tools/offline_arena.cjs'),W=require('./known-worlds.cjs');
const model=W.data(dex);
function select(b,i,style){if(!b.sides[i].requestState)return null;const legal=nativeLegal(b,i);if(!legal.length)throw Error('empty menu');if(legal.length===1)return legal[0];
 const s=b.sides[i];if(s.requestState==='move'){const a=rankPairs(b,s,style).find(v=>legal.includes(v.choice));if(a)return a.choice;}
 return ruleCmd(b,i,legal,privateWorldBoard(b));}
function hydrate(sc,ledger,force,index){
 const b=createPosition(owner,sc,ledger,index);
 try{
 for(const [j,needs] of force.entries()){
  const m=b.p1.active[j];if(needs&&(!m||!m.fainted||m.hp))throw Error('public vacancy disagrees with reconstructed native state');
  if(m)m.switchFlag=!!needs;
 }
 b.makeRequest('switch');if(b.p1.requestState!=='switch'||b.p2.requestState)throw Error('native replacement menu disagrees');
 return b;}catch(e){b.destroy();throw e;}
}
function nativeCommand(b,pair){
 const mapped=pair.map((sp,k)=>{if(sp===null)return 'pass';const i=b.p1.pokemon.findIndex(m=>m.species.id===sp&&!m.fainted&&!m.isActive);if(i<0)throw Error('ambiguous/nonlegal incoming species');return 'switch '+(i+1);}).join(', ');
 if(!nativeLegal(b,0).includes(mapped))throw Error('native replacement unmapped');return mapped;
}
function runPolicy(q,arm,emit,opt){
 const deadline=performance.now()+Math.max(0,Math.min(opt.softMs,opt.remainingMsAtDispatch??Infinity)),cap=opt.maxChoose;let nodes=0;const stop=()=>{if(performance.now()>=deadline)throw Error('deadline');};
 const proto=sim.Battle.prototype,orig=proto.choose,roots=[],cells=[];
 proto.choose=function(...args){stop();if(nodes>=cap)throw Error('native cap');nodes++;opt.onNode?.();return orig.apply(this,args);};
 try{
 stop();const v=W.buildKnownFoeWorlds({dex,ctx:q.ctx,sample:q.sample,deadline,source:model});if(!v.scenarios)return {complete:false,nodes,reason:v.reason};
 for(const [wi,world] of v.scenarios.entries()){
 if(world.allow_mega.opponent&&[...world.opponent,...world.bench.opponent].some(m=>dex.items.get(m.item).megaStone?.[dex.species.get(m.species).name]))return {complete:false,nodes,reason:'unresolved impending Mega branch'};
 const b=hydrate(world,v.ledger,q.force,wi);roots.push(b);const cmds=q.candidates.map(c=>nativeCommand(b,c));
 if(new Set(cmds).size!==cmds.length)return {complete:false,nodes,reason:'ambiguous native switch projection'};
 for(const [si,style] of ['aggressive','defensive'].entries()){const vals=[];
 for(const cmd of cmds){const w=owner.clone(b);try{w.prng=new sim.PRNG([6397,1881+wi,3583+79*si,2339]);step(w,[cmd,null]);let moves=0,phase=1;
 while(!w.ended&&phase<18&&moves<6){stop();const req=w.sides.map(s=>s.requestState);const joint=[select(w,0,'heuristic'),select(w,1,style)];if(req.includes('move'))moves++;step(w,joint);phase++;}
 vals.push(w.ended?(w.winner===w.p1.name?1:w.winner===w.p2.name?0:.5):null);
 }finally{w.destroy();}}
 cells.push({wi,style,vals});
 }}
 const ks=q.candidates.map((_,i)=>{const ds=cells.map(r=>(r.vals[i]??0)-(r.vals[q.anchor]??1)),worlds=new Set(cells.filter((v,j)=>ds[j]>0).map(c=>c.wi));return {i,mins:Math.min(...ds),sum:ds.reduce((a,b)=>a+b),worlds:worlds.size};});
 const pick=ks.filter(s=>s.i!==q.anchor&&s.mins>=0&&s.worlds===2).sort((a,b)=>b.sum-a.sum||a.i-b.i)[0]?.i??q.anchor;
 const final={nodes,complete:true,reason:pick===q.anchor?'no robust terminal improvement':'robust sampled terminal improvement',actions:[{index:pick}],cells};emit(final);return final;
 }catch(e){return {nodes,complete:false,reason:e.message};}finally{proto.choose=orig;roots.forEach(b=>b.destroy());}
}
module.exports={runPolicy,hydrate,nativeCommand};
