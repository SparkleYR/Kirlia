'use strict';
// Separate sealed offline trial. Never updates earlier frozen campaigns.
// Run sequentially on an idle worker; each output file is exclusive.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {DeadlineForecast,loadFrozenPanel,selectGame,warmInput,playClock,progressRecord}=require('./bench_clock_games.cjs');
const {owner}=require('./strategy_eval.cjs');
const ROOT=path.join(__dirname,'..');
const contractPath=path.join(ROOT,'tests/fixtures/competitive/md-postgame-entry-clock-v1.json');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function correctEntry(sample){
  const turn=sample.ledger.turn,changed=[];
  const records=sample.ledger.pokemon.opponent;
  for(const m of sample.scenario.opponent){
    const r=records[m.species];
    if(!r||turn<=1||r.fainted||r.entry!==turn-1||r.active_turns!==1||
       r.last_move||r.moves?.length||!r.was_active)continue;
    // Absence of ANY move ever observed is deliberately stronger than
    // assuming an old move happened before this entry. No hidden state.
    changed.push(m.species);
  }
  if(!changed.length)return {sample,count:0};
  const next=structuredClone(sample);
  for(const m of changed)next.ledger.pokemon.opponent[m].active_turns=0;
  return {sample:next,count:changed.length};
}
class EntryForecast extends DeadlineForecast{
  constructor(opts,enabled){super(opts);this.enabled=enabled;this.opportunities=0;}
  requestUntil(sample,deadline){
    const next=correctEntry(sample);this.opportunities+=next.count;
    return super.requestUntil(this.enabled?next.sample:sample,deadline);
  }
}
function schedule(c){
 const rows=[];
 for(const [i,roster] of c.rosters.entries())for(const seat of i%2?[2,1]:[1,2]){
  const arms=(i+seat)%2?c.arms:[...c.arms].reverse();
  for(const arm of arms)rows.push({roster,seat,arm});
 }
 return rows;
}
async function main(){
 const [models,database,out]=process.argv.slice(2);
 if(!models||!database||!out)throw Error('Usage: node tools/bench_postgame_entry.cjs MODELS DATABASE FRESH_OUTPUT_DIR');
 const cBytes=fs.readFileSync(contractPath),c=JSON.parse(cBytes);
 if(c.protocol!=='postgame-entry-clock-v1'||c.model_id!=='e00e55cd0209c76d26ad1ef267d872f018de4468ccc711c42a5fa9a2dcd11fc1'||
    c.budget!==8192||c.deadline_ms!==5000||owner.runtime.revision!==c.simulator)throw Error('Invalid contract/runtime');
 const {panel}=loadFrozenPanel(path.join(ROOT,'tests/fixtures/competitive/md-clock-holdout-v1.json'),c.panel_sha256);
 const modulePath=require.resolve('./bench_clock_games.cjs');
 const source=hash(fs.readFileSync(__filename,'utf8').replace(/\r\n/g,'\n'));
 // One process per entire campaign; no mixing workers with another trial.
 fs.mkdirSync(out,{recursive:true});
 const lock=path.join(out,'run.lock');fs.writeFileSync(lock,JSON.stringify({pid:process.pid}),{flag:'wx'});
 try{for(const job of schedule(c)){
   const {roster,seat,arm}=job,file=path.join(out,roster+'-'+seat+'-'+arm+'.json');
   const identity={protocol:c.protocol,contract:hash(cBytes),source,roster,seat,arm};
   if(fs.existsSync(file)){
     const prev=JSON.parse(fs.readFileSync(file));if(!Object.entries(identity).every(([k,v])=>prev[k]===v)||!['complete','censored'].includes(prev.status))
       throw Error('Existing output differs');continue;
   }
   const {row,lead}=selectGame(panel,{roster,seed:c.seed,split:'holdout'});
   const forecast=new EntryForecast({python:process.env.PYTHON||'python',models:path.resolve(models),database:path.resolve(database),
                                    adapterTimeout:60000,manifestHash:c.manifest_sha256},arm==='entry');
   if(forecast.modelId!==c.model_id)throw Error('Incorrect model');
   const watch=new ClockWatchdog({policyModule:modulePath}),ref=new ClockWatchdog({policyModule:modulePath});
   let result;
   try{
     const r=await forecast.requestUntil(warmInput(),performance.now()+60000);
     if(r.status!=='scenarios_only'||r.model_id!==c.model_id)throw Error('Model warmup failed');
     forecast.opportunities=0;await watch.warm();await ref.warm();
     result=await playClock(row,'staged',c.seed,seat===2,lead,forecast,watch,ref,{
       deadlineMs:c.deadline_ms,budget:c.budget,secondsRemaining:18});
   }finally{await forecast.shutdown();await watch.close();await ref.close();}
   const summary={...identity,status:result.censored?'censored':'complete',score:result.score,turns:result.turn,
     opportunities:forecast.opportunities,counts:result.counts,fallbacks:result.fallbacks,wall_ms:result.wall_ms,
     decisions:result.decisions.map(d=>progressRecord(d,'practice')),
     reference:result.referenceDecisions.map(d=>progressRecord(d,'reference'))};
   fs.writeFileSync(file,JSON.stringify(summary)+'\n',{flag:'wx'});console.log(JSON.stringify({...job,score:summary.score,opportunities:summary.opportunities}));
 }}finally{fs.unlinkSync(lock);}
}
module.exports={correctEntry,schedule};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
