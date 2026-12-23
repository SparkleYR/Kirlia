'use strict';
// Four matched end-to-end policies, synthetic local games only.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {owner,sim,ours,step}=require('./strategy_eval.cjs');
const {DeadlineForecast,decideSide,warmInput}=require('./bench_clock_games.cjs');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {practiceForecast}=require('./phase_practice_match.cjs');
const pin=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const arms=['actor','lean-search','lean-actor','independent'],seeds=[21313,21929],deadline=3000,cap=480;
function plan(index){
 return seeds.flatMap((seed,j)=>[1,2].flatMap(seat=>arms.map((_,k)=>({arm:arms[(index+j+seat+k)%4],seed,seat,
  foeOrder:['3412','5634'][(j+seat)%2]}))));
}
async function game(row,c,forecast){
 const i=c.seat-1,reg=i?[row.team,ours]:[ours,row.team],ids=reg.map(t=>t.map(m=>sim.toID(m.species)));
 const sides=reg.map((t,j)=>({name:i===j?'Practice':'Opponent',team:structuredClone(t)}));
 const b=new sim.Battle({formatid:owner.format().id,seed:[29,c.seed,4211,9141],send(){},p1:sides[0],p2:sides[1]});
 const ws=reg.map((_,j)=>new ClockWatchdog({policyModule:i===j?require.resolve('./random_v3_policy.cjs'):require.resolve('./bench_clock_games.cjs')}));
 const decisions=[],reference=[],replacements=[0,0];
 try{
  await Promise.all(ws.map(w=>w.warm()));step(b,reg.map((_,j)=>'team '+(j===i?'3614':c.foeOrder)));
  for(let rev=0;rev<128&&!b.ended;rev++){
   const cmds=[];for(const [j,s] of b.sides.entries()){
    if(!s.requestState){cmds.push(null);continue;}
    ws[j].invalidate(rev);if(s.requestState==='switch'){cmds.push(owner.legal(b,j)[0]);replacements[j]++;continue;}
    const own=i===j;
    const f=own?practiceForecast(forecast,b,j,()=>{}):null;
    const r=await decideSide({b,s,i:j,arm:own?c.arm:'defensive',registered:reg,ids,forecast:f,watchdog:ws[j],
     deadlineMs:deadline,budget:cap,secondsRemaining:18,decisionId:[row.id,c.seed,c.seat,rev,j].join('-'),stateRevision:rev});
    if(!owner.legal(b,j).includes(r.choice))throw Error('Native mapping failed');
    cmds.push(r.choice);(own?decisions:reference).push({turn:b.turn,stage:r.stage??null,nodes:r.nodes??0,lower:!!r.nodes_lower_bound,
      first:r.first_valid_ms??null,ms:r.total_ms,fallback:!!r.fallback,expiry:!!r.clock_expired,choice:sha(r.choice).slice(0,16)});
    if(f)await forecast.drain();await ws[j].drain();
   }
   step(b,cmds);
  }
  return {roster:row.id,...c,deadline,cap,complete:!!b.ended,score:!b.ended?null:!b.winner?0.5:b.winner==='Practice'?1:0,
   decisions,reference,replacements};
 }finally{b.destroy();await Promise.all(ws.map(w=>w.close()));}
}
async function main(){
 const [model,db,panel,hash,dir,shard]=process.argv.slice(2);if(!shard)throw Error('Usage: node tools/random_v3_ablation.cjs MODELS DB PANEL SHA256 OUTPUT_DIR ROSTER_ID');
 const raw=fs.readFileSync(panel);if(sha(raw)!==hash)throw Error('Invalid panel digest');
 const rows=JSON.parse(raw).rosters,index=rows.findIndex(r=>r.id===shard);if(index<0||rows.length!==4)throw Error('Need four sealed rosters and a valid shard');
 const row=rows[index];if(owner.sim.TeamValidator.get(owner.format().id).validateTeam(structuredClone(row.team))?.length)throw Error('Illegal tournament team');
 fs.mkdirSync(dir,{recursive:true});const work=path.join(dir,shard);fs.mkdirSync(work,{recursive:true});
 const contract={hash,arms,seeds,deadline,cap,rosters:rows.map(r=>r.id),model:pin.model_id,simulator:pin.simulator,
   sources:Object.fromEntries(['random_v3_ablation.cjs','random_v3_policy.cjs','clock_policy.cjs','practice_reply_search.cjs','phase_practice_match.cjs'].map(x=>[x,sha(fs.readFileSync(path.join(__dirname,x),'utf8').replace(/\r\n/g,'\n'))]))};
 const contractPath=path.join(work,'contract.json'),con=JSON.stringify(contract);if(!fs.existsSync(contractPath))fs.writeFileSync(contractPath,con,{flag:'wx'});
 if(fs.readFileSync(contractPath,'utf8')!==con)throw Error('Contract changed');
 const f=new DeadlineForecast({python:process.env.PYTHON||'python',models:path.resolve(model),database:path.resolve(db),manifestHash:pin.manifest_sha256,adapterTimeout:60000});
 try{
  const p=await f.requestUntil(warmInput(),performance.now()+60000);if(p.model_id!==pin.model_id||p.status!=='scenarios_only')throw Error('Invalid frozen model');
  for(const c of plan(index)){const file=path.join(work,[c.arm,c.seed,c.seat].join('-')+'.json');if(fs.existsSync(file))continue;
   const g=await game(row,c,f);fs.writeFileSync(file,JSON.stringify(g),{flag:'wx'});console.log(shard,c.arm,c.seed,c.seat,g.complete,g.score);
  }
 }finally{await f.shutdown();}
}
module.exports={plan,arms,seeds};if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
