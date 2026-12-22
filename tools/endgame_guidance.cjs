'use strict';
// Bounded synthetic offline challenge campaign. Nothing accepts live input.
const fs=require('node:fs'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,rankPairs}=require('./strategy_eval.cjs');
const {createPosition,value}=require('../src/python/kirlia/simulator/live-model.cjs');
const {occupied}=require('./practice_terminal_ties.cjs');
const {scoreCells}=require('./tournament_endgame.cjs');
const {fixtures,position}=require('./endgame_guidance_fixtures.cjs');
const cfg={seats:[1,2],train:[32003,32009,32027],held:[64007,64013,64019,64033,64037,64067],cap:288,deadline:5000,replyCount:3,terminalDepth:12,heldDepth:36,baselineRows:4,guidanceRows:8};
const seed=s=>[s%65536,(s*17+11)%65536,(s*37+7)%65536,(s*71+41)%65536];
const native=(m)=>m?.id;
function tags(b,focus,c){
 const a=c.split(',').map((token,i)=>{const t=/^move (\d+)/.exec(token.trim());return {kind:token.trim().split(' ')[0],move:t?b.dex.moves.get(b.sides[focus].active[i]?.moveSlots[Number(t[1])-1]?.id):null}});
 return {attack:a.some(x=>x.move&&x.move.category!=='Status'),guard:a.some(x=>['protect','detect','wideguard','quickguard','endure'].includes(native(x.move))),
 recover:a.some(x=>x.move?.heal||['recover','roost','rest','strengthsap'].includes(native(x.move))),
 priority:a.some(x=>x.move&&x.move.category!=='Status'&&(x.move.priority>0||(native(x.move)==='grassyglide'&&b.field.terrain==='grassyterrain'))),
 switch:a.some(x=>x.kind==='switch')};
}
function portfolio(b,i,max,diverse){
 const all=owner.legal(b,i);if(!all.length)return [null];
 const filtered=all.filter(c=>occupied(c,b,i)),legal=filtered.length?filtered:all;
 if(b.sides[i].requestState!=='move')return legal.slice(0,max);
 const rank=rankPairs(b,b.sides[i],'heuristic').filter(r=>legal.includes(r.choice)),out=[];
 const add=c=>{if(c&&!out.includes(c)&&out.length<max)out.push(c)};
 add(rank[0]?.choice);
 for(const style of ['aggressive','defensive'])add(rankPairs(b,b.sides[i],style).find(x=>legal.includes(x.choice))?.choice);
 if(diverse){
  for(const pred of [x=>x.attack&&x.guard,x=>x.priority,x=>x.recover,x=>x.switch,x=>x.guard&&!x.attack])
   add(rank.find(r=>pred(tags(b,i,r.choice)))?.choice);
 }
 for(const r of rank)add(r.choice);
 for(const c of legal)add(c);
 return out;
}
function normal(b,i,style){
 const s=b.sides[i];if(!s.requestState)return null;
 return s.requestState==='move'?rankPairs(b,s,style)[0]?.choice||'default':'default';
}
function advance(b,pair){
 const pending=b.sides.map(s=>Boolean(s.requestState));
 for(let i=0;i<2;i++)if(pending[i]&&!b.choose(b.sides[i].id,pair[i])&&!b.choose(b.sides[i].id,'default'))throw Error('No legal continuation');
}
function make(f,seat){
 const {scenario,ledger,prelude}=position(owner,f,seat);
 let b=createPosition(owner,scenario,ledger);
 if(prelude){
  try{
   if(prelude.some((c,i)=>!owner.legal(b,i).includes(c)))throw Error('Illegal prelude '+f.id);
   const next=owner.advanceBattle(b,prelude);b.destroy();b=next;
   if(b.sides[seat-1].requestState!=='switch'||owner.legal(b,seat-1).length<2)throw Error('Prelude did not create a meaningful forced switch');
  }catch(e){b.destroy();throw e;}
 }
 return b;
}
function evaluate(b,i){
 const o=b.ended?(b.winner===b.sides[i].name?1:b.winner?-1:0):null;
 return {outcome:o,heuristic:o??Math.tanh(value(b,{own:true,opponent:true})*(i?-1:1)/3)};
}
function rollout(root,focus,action,reply,n,depth,style){
 let b=owner.clone(root),steps=0,replacements=0,first;
 try{
  b.prng=new sim.PRNG(seed(n));
  while(!b.ended&&steps<depth){
   if(b.sides.some(s=>s.requestState==='switch'))replacements++;
   const pair=!steps?(focus?[reply,action]:[action,reply]):b.sides.map((s,i)=>normal(b,i,i===focus?'heuristic':style));
   advance(b,pair);steps++;if(steps===1)first=evaluate(b,focus).heuristic;
  }
  return {...evaluate(b,focus),first,steps,replacements};
 }finally{b.destroy();}
}
function select(root,focus,guided,now=()=>performance.now()){
 const start=now(),rows=portfolio(root,focus,guided?cfg.guidanceRows:cfg.baselineRows,guided),cols=portfolio(root,1-focus,cfg.replyCount,true);
 let nodes=0,valid=false,cutoff=false,shallowRounds=0,terminalRounds=0,censored=0,tied=0,firstValid=null,incumbent=rows[0];
 const stop=()=>now()-start>=cfg.deadline;
 function sweep(actions,depth,k,cells,terminal){
  if(nodes+actions.length*cols.length*depth>cfg.cap||stop()){if(stop())cutoff=true;return false}
  const batch=actions.map(()=>cols.map(()=>null));
  for(let i=0;i<actions.length;i++)for(let j=0;j<cols.length;j++){
   if(stop()){cutoff=true;break;}
   const r=rollout(root,focus,actions[i],cols[j],cfg.train[k%cfg.train.length]+Math.floor(k/cfg.train.length)*37,depth,['heuristic','defensive','aggressive'][k%3]);
   nodes+=r.steps;censored+=terminal&&r.outcome===null?1:0;
   batch[i][j]=terminal?(r.outcome??r.heuristic*.2):r.heuristic;
  }
  if(batch.some(r=>r.includes(null))||stop()){cutoff=stop();return false}
  batch.forEach((r,i)=>r.forEach((v,j)=>cells[i][j].push(v)));
  return true;
 }
 const grid=arr=>arr.map(()=>cols.map(()=>[]));
 const shallow=grid(rows);let shortScores=[];
 const screen=(guided?2:1000);
 for(let k=0;k<screen;k++){
  if(!sweep(rows,1,k,shallow,false))break;
  shallowRounds++;shortScores=shallow.map(scoreCells);
  const max=Math.max(...shortScores),ties=shortScores.map((v,i)=>Math.abs(v-max)<1e-12?i:-1).filter(i=>i>=0);
  tied=ties.length;incumbent=rows[ties[0]];valid=true;if(firstValid===null)firstValid=now()-start;
 }
 let finalists=[];
 if(guided&&valid){
  // Reserve scarce terminal solves for 3 lines: top shallow lines plus the
  // highest alternate preservation/priority plan if available.
  const sorted=rows.map((c,i)=>({c,i,v:shortScores[i]})).sort((a,b)=>b.v-a.v||a.i-b.i);
  finalists=sorted.slice(0,2);
  const alternate=sorted.find(r=>!finalists.includes(r)&&(tags(root,focus,r.c).guard||tags(root,focus,r.c).recover||tags(root,focus,r.c).priority||tags(root,focus,r.c).switch));
  if(alternate)finalists.push(alternate);else if(sorted[2])finalists.push(sorted[2]);
  const deep=grid(finalists);
  for(let k=0;;k++){
   if(!sweep(finalists.map(x=>x.c),cfg.terminalDepth,k+31,deep,true))break;
   terminalRounds++;
   const scores=deep.map(scoreCells),max=Math.max(...scores),ties=scores.map((v,i)=>Math.abs(v-max)<1e-12?i:-1).filter(i=>i>=0);
   tied=ties.length;incumbent=finalists[ties.reduce((a,b)=>finalists[b].v>finalists[a].v?b:a,ties[0])].c;
  }
 }
 return {command:incumbent,nodes,valid,cutoff,shallowRounds,terminalRounds,censored,tied,first_valid_ms:firstValid,elapsed_ms:now()-start,root_candidates:rows.length,reply_candidates:cols.length,finalists:finalists.length};
}
function trial(){
 console.log(JSON.stringify({contract:cfg,source_sha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),fixture_sha256:crypto.createHash('sha256').update(fs.readFileSync(require.resolve('./endgame_guidance_fixtures.cjs'))).digest('hex')}));
 for(const f of fixtures)for(const seat of cfg.seats){
  const b=make(f,seat),focus=seat-1;
  try{
   const selection={};
   for(const a of seat===1?['baseline','guided']:['guided','baseline'])selection[a]=select(b,focus,a==='guided');
   const reply=portfolio(b,1-focus,cfg.replyCount,true);
   const outcomes=cfg.held.map((n,i)=>({seed:n,...Object.fromEntries(Object.entries(selection).map(([a,r])=>[a,rollout(b,focus,r.command,reply[i%reply.length],n,cfg.heldDepth,['heuristic','defensive','aggressive'][i%3])]))}));
   console.log(JSON.stringify({case:f.id,theme:f.theme,seat,root_request:b.sides[focus].requestState,root_legal:owner.legal(b,focus).length,selection,outcomes}));
  }finally{b.destroy();}
 }
}
module.exports={cfg,make,portfolio,rollout,select,trial};
if(require.main===module)trial();
