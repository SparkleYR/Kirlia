'use strict';
// Sealed offline opening comparison only. Both policies receive spectator public
// prefix and own registration, never the evaluation opponent sheet.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {spawn}=require('node:child_process'),{createInterface}=require('node:readline');
const {owner,sim,dex,ours,step,rankPairs}=require('./strategy_eval.cjs');
const {DeadlineForecast,warmInput,decideSide}=require('./bench_clock_games.cjs');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {buildView}=require('./bench_public_view.cjs');
const {effective}=require('./practice_projection.cjs');
const {extractChannelMessages}=require('../out/engine/md/upstream/dist/sim/battle.js');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const pinned=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
const root=path.resolve(__dirname,'..');
const panelHash='1eb5dcc34ba5e11038aea7aea6a0ae6c1fb5e15e9d773d62e91368921b3169fb';
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
class RiskForecast extends DeadlineForecast{
 // Narrow alternative transport: same single-flight JSONL checks and parent
 // deadline/retirement protocol as DeadlineForecast, only script differs.
 open(){
  this.starts++;
  const o=this.options,child=spawn(o.python,['-u',path.join(root,'tools/bench_risk_worlds.py'),
   '--database',o.database,'--models',o.models,'--input','-','--scenarios-only','--timeout',String(o.adapterTimeout/1000)],
   {cwd:root,env:{...process.env,PYTHONPATH:[path.join(root,'src/python'),root,process.env.PYTHONPATH].filter(Boolean).join(path.delimiter)},
    stdio:['pipe','pipe','inherit'],detached:process.platform!=='win32'});
  this.proc=child;
  const fail=error=>{
   if(this.proc!==child)return;
   this.proc=null;
   if(this.pending){const p=this.pending;this.pending=null;clearTimeout(p.timer);p.reject(error);}
  };
  child.once('error',fail);child.once('exit',(code,signal)=>fail(Error('Alternative adapter exited '+(signal||code))));
  child.stdin.on('error',fail);
  createInterface({input:child.stdout,crlfDelay:Infinity}).on('line',line=>{
   if(this.proc!==child||!this.pending)return;
   const p=this.pending;this.pending=null;clearTimeout(p.timer);
   try{
    const result=JSON.parse(line);
    if(result.id!==p.id)throw Error('Alternative adapter JSONL ID mismatch');
    if((result.status==='scenarios_only'||result.model_id)&&result.model_id!==this.modelId)
     throw Error('Alternative adapter failed exact model ID verification');
    p.resolve(result);
   }catch(e){p.reject(e);this.stop();}
  });
 }
}

function order(b,i){const a=b.sides[i].active[0],c=b.sides[1-i].active[0];return Math.sign(a.getActionSpeed()-c.getActionSpeed());}
async function run(){
 const [models,db,out]=process.argv.slice(2);if(!out)throw Error('Usage: node tools/speed_risk_positions.cjs MODEL DB OUTPUT');
 const raw=fs.readFileSync(path.join(root,'out/elite-panel-v2.json'));if(hash(raw)!==panelHash)throw Error('Wrong sealed panel');
 const rows=JSON.parse(raw).rosters,options={python:process.env.PYTHON||'python',models:path.resolve(models),database:path.resolve(db),manifestHash:pinned.manifest_sha256,adapterTimeout:60000};
 const fsr={stock:new DeadlineForecast(options),risk:new RiskForecast(options)},results=[];
 try{for(const f of Object.values(fsr)){const w=await f.requestUntil(warmInput(),performance.now()+60000);if(w.model_id!==pinned.model_id||w.status!=='scenarios_only')throw Error('Unverified model');}
 for(const [idx,row] of rows.entries())for(const seat of [1,2]){
  const own=seat-1,foe=1-own,reg=seat===1?[ours,row.team]:[row.team,ours],ids=reg.map(t=>t.map(m=>sim.toID(m.species)));
  const b=new sim.Battle({formatid:owner.format().id,seed:[271,64103,4201,311],send(){},p1:{name:'A',team:structuredClone(reg[0])},p2:{name:'B',team:structuredClone(reg[1])}});
  try{const orders=seat===1?['3614','3456']:['3456','3614'];step(b,orders.map(x=>'team '+x));
   const real=order(b,own),opp=b.sides[foe],reference=rankPairs(b,opp,'defensive').find(r=>owner.legal(b,foe).includes(r.choice))?.choice||owner.legal(b,foe)[0];
   const result={roster:row.id,seat,realOrder:real,arms:[]};
   for(const arm of (idx+seat)%2?['stock','risk']:['risk','stock']){
    const w=new ClockWatchdog({policyModule:path.join(__dirname,'practice_lean_reply_search.cjs')});let meta=null,worldOrders=[];
    try{await w.warm();w.invalidate(0);const f=fsr[arm],sampleHash=[];
     const wrapper={modelId:f.modelId,async requestUntil(raw,until){const input=effective(raw,extractChannelMessages(b.log.join('\n'),[0])[0],own);sampleHash.push(hash(JSON.stringify(input)));const x=await f.requestUntil(input,until);meta=x.risk_world_selection??null;
      // Audit native forecast ordering OUTSIDE the decision clock below. No
      // extra simulator construction before the candidate publication.
      wrapper.forecast=x.request;return x;}};
     const r=await decideSide({b,s:b.sides[own],i:own,arm:'staged',registered:reg,ids,forecast:wrapper,watchdog:w,deadlineMs:3000,budget:240,secondsRemaining:18,decisionId:'risk-'+idx+'-'+seat,stateRevision:0});
     if(!owner.legal(b,own).includes(r.choice))throw Error('Bad mapped decision');
     if(wrapper.forecast)for(const [j,sc] of wrapper.forecast.scenarios.entries()){
      const n=createPosition(owner,sc,wrapper.forecast.ledger,j);try{worldOrders.push(order(n,0));}finally{n.destroy();}}
     // Evaluate each mapped initial choice against the same fixed defensive
     // reply in the actual sealed assumed build, with common RNG. No win claim.
     const cmds=seat===1?[r.choice,reference]:[reference,r.choice];b.prng=new sim.PRNG([311,1209,31,523]);const n=owner.advanceBattle(b,cmds);
     try{const hp=s=>s.pokemon.reduce((sum,m)=>sum+m.hp/m.maxhp,0);result.arms.push({arm,changed:meta,orders:worldOrders,orderCovered:worldOrders.includes(real),nodes:r.nodes,censoredNodes:r.nodes_lower_bound,firstMs:r.first_valid_ms,totalMs:r.total_ms,expiry:r.clock_expired,fallback:!!r.fallback,stage:r.stage,choiceDigest:hash(r.choice),koOwn:n.sides[own].pokemon.filter(m=>m.fainted).length,koFoe:n.sides[foe].pokemon.filter(m=>m.fainted).length,hpOwn:hp(n.sides[own]),hpFoe:hp(n.sides[foe]),inputDigest:sampleHash[0]});}finally{n.destroy();}
    }finally{await w.close();await fsr[arm].drain();}
   }
   results.push(result);console.error(row.id,seat,result.arms.map(r=>[r.arm,r.changed?.status,r.stage]));
  }finally{b.destroy();}
 }}finally{for(const f of Object.values(fsr))await f.shutdown();}
 fs.writeFileSync(out,JSON.stringify({panelHash,seed:64103,deadlineMs:3000,budget:240,orders:['3614','3456'],results},null,2)+'\n',{flag:'wx'});
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
