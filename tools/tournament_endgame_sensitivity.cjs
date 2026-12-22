'use strict';
// Sensitivity-conditioned open-sheet offline practice experiment. The probe
// is independent of both selection arms and the reserved held seeds.
const fs=require('node:fs'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,ours,rankPairs,step}=require('./strategy_eval.cjs');
const {value}=require('../src/python/kirlia/simulator/live-model.cjs');
const {occupied}=require('./practice_terminal_ties.cjs');
const {scoreCells}=require('./tournament_endgame.cjs');
const cfg={discovery:[46021,46027,46037,46049,46051,46061],probe:[37003,37019],train:[31013,31019],evaluate:[63029,63031,63059,63067],
 seats:[1,2],maxTurns:35,maxBoardsPerSeed:3,depth:8,probeDepth:16,heldDepth:24,rows:5,replies:3,cap:240,deadline:5000};
const seed=s=>[s%65536,(s*17+11)%65536,(s*37+7)%65536,(s*71+41)%65536];
const living=s=>s.pokemon.filter(m=>!m.fainted&&m.hp);
const guard=new Set('protect detect spikyshield kingsshield banefulbunker silktrap burningbulwark wideguard quickguard endure'.split(' '));
function labels(b,i,cmd){
 return cmd.split(',').flatMap((action,j)=>{
  const t=/^move (\d+)/.exec(action.trim());if(!t)return [];
  const m=b.sides[i].active[j]?.moveSlots[Number(t[1])-1];return m?[b.dex.moves.get(m.id)]:[];
 });
}
function candidates(b,i,max){
 const legal=owner.legal(b,i),filtered=legal.filter(c=>occupied(c,b,i)),allowed=filtered.length?filtered:legal,rows=[];
 const append=x=>{if(x&&!rows.includes(x)&&rows.length<max)rows.push(x)};
 const heuristic=rankPairs(b,b.sides[i],'heuristic').filter(r=>allowed.includes(r.choice));
 const attacks=c=>labels(b,i,c).some(m=>m.category!=='Status');
 const guarded=c=>labels(b,i,c).some(m=>guard.has(m.id));
 append(heuristic[0]?.choice);
 append(rankPairs(b,b.sides[i],'aggressive').find(x=>allowed.includes(x.choice)&&attacks(x.choice)&&!guarded(x.choice))?.choice);
 // Preserve a meaningful partner-active attack+guard family when available.
 append(heuristic.find(x=>guarded(x.choice)&&attacks(x.choice))?.choice);
 append(rankPairs(b,b.sides[i],'defensive').find(x=>allowed.includes(x.choice))?.choice);
 append(heuristic.find(x=>guarded(x.choice)&&!attacks(x.choice))?.choice);
 for(const x of heuristic)append(x.choice);
 for(const x of allowed)append(x);
 return rows;
}
function normal(b,i,style='heuristic'){
 const s=b.sides[i];if(!s.requestState)return null;
 return s.requestState==='move'?rankPairs(b,s,style)[0]?.choice||'default':'default';
}
function advance(b,pair){
 const pending=b.sides.map(s=>Boolean(s.requestState));
 for(let i=0;i<2;i++)if(pending[i]&&!b.choose(b.sides[i].id,pair[i])&&!b.choose(b.sides[i].id,'default'))throw Error('No legal fallback');
}
function result(b,i){
 const outcome=b.ended?(b.winner===b.sides[i].name?1:b.winner?-1:0):null;
 return {outcome,heuristic:outcome??Math.tanh(value(b,{own:true,opponent:true})*(i?-1:1)/3)};
}
function rollout(root,focus,action,reply,n,depth,style){
 let b=owner.clone(root),steps=0,first;
 try{
  b.prng=new sim.PRNG(seed(n));
  while(!b.ended&&steps<depth){
   const pair=!steps?(focus?[reply,action]:[action,reply]):b.sides.map((s,i)=>normal(b,i,i===focus?'heuristic':style));
   advance(b,pair);steps++;
   if(steps===1)first=result(b,focus).heuristic;
  }
  return {...result(b,focus),first,steps};
 }finally{b.destroy();}
}
function probe(root,focus,own,replies){
 let samples=0,censored=0;
 if(own.length<2)return {separated:false,samples,censored};
 // Pairwise differences must occur on the SAME neutral reply and RNG,
 // not simply from comparing different stochastic runs.
 for(const n of cfg.probe)for(const reply of replies){
  const known=new Set();
  for(const cmd of own){
   const r=rollout(root,focus,cmd,reply,n,cfg.probeDepth,'heuristic');samples++;
   if(r.outcome===null)censored++;else known.add(r.outcome);
  }
  if(known.size>1)return {separated:true,samples,censored};
 }
 return {separated:false,samples,censored};
}
function discover(row,seat,n){
 const swapped=seat===2,teams=swapped?[row.team,ours]:[ours,row.team],focus=seat-1;
 const b=new sim.Battle({formatid:'gen9championsvgc2026regmd',seed:seed(n),send(){},p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])}});
 const checked=[];let reached=null;
 try{
  step(b,(swapped?[row.lead,'3614']:['3614',row.lead]).map(x=>'team '+x));
  for(let count=0;!b.ended&&b.turn<=cfg.maxTurns&&count<3*cfg.maxTurns;count++){
   if(b.requestState==='move'&&Math.max(...b.sides.map(s=>living(s).length))<=2&&b.turn>=4&&checked.length<cfg.maxBoardsPerSeed){
    const own=candidates(b,focus,cfg.rows),replies=candidates(b,1-focus,cfg.replies),p=probe(b,focus,own,replies);
    checked.push({turn:b.turn,...p,own_candidates:own.length,foe_candidates:replies.length});
    if(p.separated){reached={root:owner.clone(b),own,replies};break;}
   }
   advance(b,b.sides.map((s,i)=>normal(b,i,['heuristic','defensive','aggressive'][(n+b.turn)%3])));
  }
  return {checked,reached};
 }finally{b.destroy();}
}
function chooseIndices(scores,tiebreak){
 const max=Math.max(...scores),indices=scores.map((v,i)=>Math.abs(v-max)<1e-12?i:-1).filter(i=>i>=0);
 const selected=indices.reduce((a,b)=>tiebreak[b]>tiebreak[a]+1e-12?b:a,indices[0]);
 return {first:indices[0],preserved:selected,tied:indices.length};
}
function select(root,focus,own,foes,terminal,now=()=>performance.now()){
 const start=now(),cells=own.map(()=>foes.map(()=>[])),shallow=own.map(()=>foes.map(()=>[]));
 let nodes=0,unresolved=0,rounds=0,cutoff=false,first=0,preserved=0,tied=0;
 const depth=terminal?cfg.depth:1;
 for(let k=0;k<Math.floor(cfg.cap/(own.length*foes.length*depth));k++){
  const batch=own.map(()=>foes.map(()=>null));
  for(let i=0;i<own.length;i++)for(let j=0;j<foes.length;j++){
   if(now()-start>=cfg.deadline){cutoff=true;break;}
   const r=rollout(root,focus,own[i],foes[j],cfg.train[k%cfg.train.length]+Math.floor(k/cfg.train.length)*19,depth,'heuristic');
   nodes+=r.steps;unresolved+=Number(r.outcome===null);batch[i][j]=r;
  }
  if(batch.some(r=>r.includes(null))||now()-start>=cfg.deadline){cutoff=true;break;}
  for(let i=0;i<own.length;i++)for(let j=0;j<foes.length;j++){const r=batch[i][j];cells[i][j].push(terminal?(r.outcome??0):r.heuristic);shallow[i][j].push(r.first);}
  ({first,preserved,tied}=chooseIndices(cells.map(scoreCells),shallow.map(scoreCells)));rounds++;
 }
 const common={nodes,unresolved,elapsed_ms:now()-start,valid:rounds>0,rounds,cutoff,tied};
 return {first:{...common,command:own[first]},preserved:{...common,command:own[preserved]}};
}
function experiment(panel){
 for(const row of panel.rosters)for(const seat of cfg.seats){
  if(!owner.team(row.team).valid)throw Error('Illegal roster '+row.id);
  for(const n of cfg.discovery){
   const {checked,reached}=discover(row,seat,n);
   if(!reached){console.log(JSON.stringify({roster:row.id,seat,discovery:n,status:'not_reached',checked}));continue;}
   const {root,own,replies}=reached,focus=seat-1;
   try{
    const selection={};
    for(const arm of seat===1?['baseline','terminal']:['terminal','baseline']){
     const r=select(root,focus,own,replies,arm==='terminal');
     selection[arm]=r.first;if(arm==='terminal')selection['terminal_tiebreak']=r.preserved;
    }
    const outcomes=cfg.evaluate.map((s,i)=>({seed:s,...Object.fromEntries(Object.entries(selection).map(([a,r])=>[a,rollout(root,focus,r.command,replies[i%replies.length],s,cfg.heldDepth,['heuristic','aggressive','defensive'][i%3]).outcome]))}));
    console.log(JSON.stringify({roster:row.id,seat,discovery:n,status:'reached',checked,turn:root.turn,living:root.sides.map(s=>living(s).length),candidate_count:own.length,guard_candidates:own.filter(c=>labels(root,focus,c).some(m=>guard.has(m.id))).length,reply_count:replies.length,selection,outcomes}));
   }finally{root.destroy();}
   break;
  }
 }
}
if(require.main===module){
 const raw=fs.readFileSync(process.argv[2]);
 console.log(JSON.stringify({contract:cfg,panel_sha256:crypto.createHash('sha256').update(raw).digest('hex'),source_sha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')}));
 experiment(JSON.parse(raw));
}
module.exports={cfg,candidates,probe,chooseIndices,discover,select,experiment};
