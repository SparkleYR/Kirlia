'use strict';
// Prospectively drawn simulation positions on the separately sealed ladder
// team cohort, not live or submitted game logs. No arbitrary external input.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {owner,sim,ours,step,rankPairs}=require('./strategy_eval.cjs');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {practiceForecast}=require('./phase_practice_match.cjs');
const {DeadlineForecast,warmInput,decideSide}=require('./bench_clock_games.cjs');
const {usable}=require('./practice_reply_search.cjs');
const {rollout}=require('./endgame_guidance.cjs');
const {reply,cfg}=require('./priority_v3_trial.cjs');
const pin=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
const contract={panel:'d4bb326a80b2ac36c8a38fe3e7267436e86c1a050a741b2793aa4a642b3b4147',trajectorySeeds:[26801,26813,26821,26833,26839,26849],
  own:'3614',foe:['3412','5634'],seats:[1,2],held:[65203,65213,65239,65257,65267,65269],deadline:3000,maxChoose:480};
const ownToken='Practice',foeToken='Opponent',field={allow_mega:{own:true,opponent:true}},frac=m=>m.hp/m.maxhp;
function prefix(row,seatIndex){
 let board=null,nearest=Infinity,count=0,positions=0,chosenSeed=null;
 const i=seatIndex,reg=i?[row.team,ours]:[ours,row.team],ids=reg.map(t=>t.map(m=>sim.toID(m.species)));
 try{
  for(const [j,seed] of contract.trajectorySeeds.entries()){
   const sides=reg.map((t,k)=>({name:k===i?ownToken:foeToken,team:structuredClone(t)}));
   const b=new sim.Battle({formatid:owner.format().id,seed:[113,seed,307,1009],send(){},p1:sides[0],p2:sides[1]});count++;
   try{
    step(b,reg.map((t,k)=>'team '+(k===i?contract.own:contract.foe[(i+j)%2])));
    for(let z=0;!b.ended&&z<100;z++){
     if(b.sides.every(s=>s.requestState==='move')){
      const attackers=b.sides[i].active.filter(m=>m&&!m.fainted&&m.moveSlots.some(s=>s.pp>0&&s.id!=='fakeout'&&(s.id==='grassyglide'||b.dex.moves.get(s.id).priority>0)&&b.dex.moves.get(s.id).category!=='Status'));
      const defenders=b.sides[1-i].active.filter(m=>m&&!m.fainted);
      if(attackers.length&&defenders.length){
       positions++;
       const excess=Math.max(0,Math.min(...attackers.map(frac))-.35)+Math.max(0,Math.min(...defenders.map(frac))-.40);
       if(excess<nearest){if(board)board.destroy();board=owner.clone(b);nearest=excess;chosenSeed=seed;}
       if(nearest===0)break;
      }
     }
     const cmds=b.sides.map((s,k)=>{
      if(!s.requestState)return null;if(s.requestState==='switch')return owner.legal(b,k)[0];
      const leg=new Set(usable(b,k,field));return rankPairs(b,s,['heuristic','defensive','aggressive'][(j+k)%3]).find(x=>leg.has(x.choice))?.choice||[...leg][0];
     });step(b,cmds);
    }
   }finally{b.destroy();}
   if(nearest===0)break;
  }
  return {b:board,reg,ids,count,positions,seed:chosenSeed,threshold:nearest===0};
 }catch(e){if(board)board.destroy();throw e;}
}
async function run(models,db,panel){
 const raw=fs.readFileSync(panel);if(crypto.createHash('sha256').update(raw).digest('hex')!==contract.panel)throw Error('Expected sealed ladder sample');
 const teams=JSON.parse(raw).rosters,res=[];
 const fa=new DeadlineForecast({python:process.env.PYTHON||'python',models:path.resolve(models),database:path.resolve(db),manifestHash:pin.manifest_sha256,adapterTimeout:60000});
 try{
  const warm=await fa.requestUntil(warmInput(),performance.now()+60000);if(warm.model_id!==pin.model_id)throw Error('Wrong model');
  for(const [idx,row] of teams.entries())for(const seat of contract.seats){
   const i=seat-1,{b,reg,ids,...info}=prefix(row,i);
   if(!b){res.push({roster:row.id,seat,info,decision:null,held:[]});continue;}
   try{
    const d={};for(const a of ((idx+seat)%2?['lean','verify']:['verify','lean'])){
     const w=new ClockWatchdog({policyModule:require.resolve(a==='lean'?'./practice_lean_reply_search.cjs':'./priority_v3_policy.cjs')});
     try{
      await w.warm();w.invalidate(0);
      const r=await decideSide({b,s:b.sides[i],i,arm:'staged',registered:reg,ids,forecast:practiceForecast(fa,b,i,()=>{}),watchdog:w,
       deadlineMs:contract.deadline,budget:contract.maxChoose,secondsRemaining:18,decisionId:row.id+'-'+seat+'-'+a,stateRevision:0});
      if(!owner.legal(b,i).includes(r.choice))throw Error('Illegal action returned');
      d[a]={choice:r.choice,stage:r.stage??null,nodes:r.nodes,lower:!!r.nodes_lower_bound,firstMs:r.first_valid_ms??null,totalMs:r.total_ms,inferred:!r.fallback,expired:!!r.clock_expired};
     }finally{await w.close();await fa.drain();}
    }
    const held=contract.held.map((seed,j)=>{const foe=reply(b,i,j),cmd=d.lean.choice,other=d.verify.choice;
     const x=rollout(b,i,cmd,foe,seed,32,cfg.styles[j%3]).outcome;
     return {seed,lean:x,verify:cmd===other?x:rollout(b,i,other,foe,seed,32,cfg.styles[j%3]).outcome};});
    res.push({roster:row.id,seat,turn:b.turn,info,d,held});console.error(row.id,seat,info.threshold,d.lean.stage,d.verify.stage);
   }finally{b.destroy();}
  }
 }finally{await fa.shutdown();}
 return {contract,rows:res};
}
module.exports={contract,prefix};if(require.main===module)run(...process.argv.slice(2)).then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1});
