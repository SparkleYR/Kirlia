'use strict';
// Secondary development diagnostic. Freeze preferred labels before this pass.
// Fresh RNG, different policies; never evaluate an actual episode continuation.
const fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {owner,sim,rankPairs}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {snapshot,load}=require('../../tools/oracle_teacher_v2.cjs'),{replay,context}=require('./generate.cjs');
const {command,stream,style}=require('../../src/python/kirlia/simulator/md_actions.cjs'),weights=require('../../src/python/kirlia/resources/md-manual-actor.json');
const rounds=12,maxPhases=240;
const actor=()=>({policy:weights,sample:false,decisions:0,changed:0});
function rootReplies(bytes,i){
 const b=load(bytes,8819327),opp=b.sides[1-i],legal=arenaLegal(owner,b,1-i),set=new Set(legal),r=stream(550612),kind=['heuristic','aggressive','defensive'];
 try{
  const a=command(b,opp,r,style(r),{...actor(),legal:set}),best=kind.map(k=>rankPairs(b,opp,k).find(x=>set.has(x.choice))?.choice||a);
  const ret=[a,...best].map(c=>set.has(c)?c:legal[0]);if(ret.some(c=>!set.has(c)))throw Error('invalid root replies');return ret;
 }finally{b.destroy();}
}
function game(bytes,seat,initial,reply,seed,kind){
 const b=load(bytes,seed),rs=[stream(seed+229),stream(seed+557)],styles=rs.map(style),models=[actor(),actor()];let repairs=0,phases=0;
 try{
  for(;!b.ended&&phases<maxPhases;phases++){
   const dynamics=b.prng;let cs;
   try{
    cs=b.sides.map((s,i)=>{
     if(!s.requestState)return null;if(!phases)return i===seat?initial:reply;
     // Disjoint policy stream, NOT the simulation transitions' future RNG.
     b.prng=new sim.PRNG([431,phases,((seed*29+i*977)>>>0)%65536,1297]);
     if(kind===0||i===seat)return command(b,s,rs[i],styles[i],s.requestState==='move'?models[i]:null);
     return command(b,s,rs[i],styles[i]);
    });
   }finally{b.prng=dynamics;}
   for(const [i,c] of cs.entries())if(c!==null&&!b.choose(b.sides[i].id,c)){
    if(!phases)throw Error('root command became illegal');
    repairs++;if(!b.choose(b.sides[i].id,'default'))throw Error('native fallback rejected');
   }
  }
  return {score:b.ended?(b.winner?Number(b.winner===b.sides[seat].name):.5):null,repairs,phases};
 }finally{b.destroy();}
}
function confirm(group,row,oracle){
 const [a,b]=[replay(group.teams,group.seed,oracle.episode_prefix),replay(oracle.alternate.teams,group.seed,oracle.alternate.steps)];if(!a||!b)throw Error('invalid paired world');
 const clock=performance.now();try{
  const worlds=[a,b].map((v,j)=>{
   const i=row.context.seat,d=context(v,i,group.teams[i]),bytes=snapshot(v);if(d.digest!==row.context_sha256||!bytes)throw Error('public digest');
   const replies=rootReplies(bytes,i),pairs=[];
   for(let k=0;k<rounds;k++){
    const salt=(913711+group.id*42071+row.rev*811+i*6553+k*311)>>>0;const r=replies[k%4],kind=Math.floor(k/4)%2;
    // The same reply, dynamics seed and policy streams paired between actions.
    const anchor=game(bytes,i,row.incumbent,r,salt,kind),alternative=game(bytes,i,row.preferred,r,salt,kind);
    pairs.push({reply_index:k%4,policy:kind?'ordinary heuristic opponent':'frozen actor opponent',anchor,alternative});
   }
   const comparable=pairs.filter(x=>x.anchor.score!==null&&x.alternative.score!==null);
   const delta=comparable.reduce((s,x)=>s+x.alternative.score-x.anchor.score,0);return {replies,pairs,paired_samples:comparable.length,paired_net:delta,
    anchor:comparable.reduce((s,x)=>s+x.anchor.score,0),alternative:comparable.reduce((s,x)=>s+x.alternative.score,0)};
  });
  return {id:row.id,split:row.split,preferred:row.preferred,incumbent:row.incumbent,worlds,elapsed_ms:performance.now()-clock,
    confirmed:worlds.every(v=>v.paired_samples===rounds&&v.paired_net>=2),conflict:worlds.some(v=>v.paired_net<0)};
 }finally{a.destroy();b.destroy();}
}
if(require.main===module){const [mf,dir,shard,parts]=process.argv.slice(2),p=JSON.parse(fs.readFileSync(mf)),all=fs.readdirSync(dir);
 for(const f of all.filter(f=>/^public-\d+-\d+-\d+\.json$/.test(f)).sort()){
  const r=JSON.parse(fs.readFileSync(path.join(dir,f)));if(!r.preferred||r.roster_group%Number(parts)!==Number(shard))continue;
  const z=JSON.parse(fs.readFileSync(path.join(dir,'oracle-'+r.id+'.json'))),output=path.join(dir,'confirm-'+r.id+'.json');
  if(fs.existsSync(output))continue;const result=confirm(p.groups[r.roster_group],r,z);fs.writeFileSync(output,JSON.stringify(result),{flag:'wx'});console.log(JSON.stringify({id:r.id,confirmed:result.confirmed,conflict:result.conflict,worlds:result.worlds.map(x=>[x.anchor,x.alternative,x.paired_net])}));
 }}
module.exports={confirm,rootReplies,game};
