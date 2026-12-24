'use strict';
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads'),fs=require('node:fs'),path=require('node:path'),G=require('./game.cjs'),H=require('./hypotheses.cjs'),{sha}=require('./common.cjs'),{stream}=require('../../src/python/kirlia/simulator/md_actions.cjs');
const mean=x=>x.reduce((n,v)=>n+v,0)/x.length,delta=(rows,anchor)=>rows.map((r,i)=>r.score-anchor[i].score);
const keys=str=>Object.keys(str).sort().join('/');
function acceptable(a,b,contexts,minGain){
 if(a.length!==contexts.length||b.length!==contexts.length)return false;
 const d=delta(a,b);if(mean(d)<minGain)return false;
 // Avoid a gain solely against one hidden world, one bring or one policy.
 for(const key of ['world','bring','mode'])for(const v of new Set(contexts.map(x=>x[key])))if(mean(d.filter((_,i)=>contexts[i][key]===v))<0)return false;
 return true;
}
function contexts(worlds,own,seed){
 const screen=[],confirm=[];
 for(let i=0;i<worlds.length;i++){
  const r=G.rankPlans(worlds[i].team,own.map(m=>m.species)),anchor=r[0].order,alt=r.find(x=>G.lead(x.order)!==G.lead(anchor)&&G.four(x.order)!==G.four(anchor)).order;
  for(let bring=0;bring<2;bring++)for(let q=0;q<(i<2?1:2);q++){
   const swap=Boolean((i+bring+q)%2),mode=((i+q)%2)?'pressure':'control';
   (i<2?screen:confirm).push({world:i,bring,order:bring?alt:anchor,mode,seed:(seed+15377*i+1301*bring+4327*q)%65536,swap});
  }
 }return {screen,confirm};
}
function compute({ownTeam,foeSpecies,deadlineAt,trainingHash},notify=()=>{}){
 const started=performance.now(),anchor=G.rankPlans(ownTeam,foeSpecies)[0].order,ranks=G.rankPlans(ownTeam,foeSpecies),plans=G.candidates(ranks);
 const bytes=fs.readFileSync(path.join(__dirname,'out/training.json'));if(sha(bytes)!==trainingHash)throw Error('Training seal changed');
 const data=JSON.parse(bytes),seed=parseInt(sha(JSON.stringify({ownTeam,foeSpecies,salt:'preview-plan-race-v1'})).slice(0,8),16)%65536;
 const worlds=H.generate(H.fromTraining(data),foeSpecies,stream(seed^0x6f3a21),4),{screen,confirm}=contexts(worlds,ownTeam,seed);
 let games=0,calls=0;const finish=(order,reason,screenRows={},confirmRows={})=>({anchor,order,reason,plans,games,calls,screenRows,confirmRows,contexts:{screen,confirm},donorOverlap:worlds.map(w=>w.donorOverlap),latencyMs:performance.now()-started,acceptance:order!==anchor});
 const run=(plan,c)=>{const r=G.terminal([ownTeam,worlds[c.world].team],[plan,c.order],['balanced',c.mode],c.seed,c.swap,{deadline:deadlineAt});games++;calls+=r.calls;notify({games,calls});return r;};
 const screenRows=Object.fromEntries(plans.map(p=>[p,[]]));for(const c of screen)for(const p of plans)screenRows[p].push(run(p,c));
 notify({stage:'screen-complete',games,calls,screenRows});
 const pass=plans.filter(p=>p!==anchor&&acceptable(screenRows[p],screenRows[anchor],screen,.25));
 pass.sort((a,b)=>mean(delta(screenRows[b],screenRows[anchor]))-mean(delta(screenRows[a],screenRows[anchor]))||plans.indexOf(a)-plans.indexOf(b));
 if(!pass.length)return finish(anchor,'screen-no-robust-gain',screenRows);
 const challenger=pass[0],confirmRows={[anchor]:[],[challenger]:[]};
 for(const c of confirm)for(const p of [anchor,challenger])confirmRows[p].push(run(p,c));
 if(!acceptable(confirmRows[challenger],confirmRows[anchor],confirm,.25))return finish(anchor,'confirmation-no-robust-gain',screenRows,confirmRows);
 return finish(challenger,'confirmation-complete',screenRows,confirmRows);
}
async function choose({ownTeam,foeSpecies,trainingHash},budgetMs=18000){
 if(!Number.isSafeInteger(budgetMs)||budgetMs<50||budgetMs>18000||!Array.isArray(ownTeam)||ownTeam.length!==6||!Array.isArray(foeSpecies)||foeSpecies.length!==6||foeSpecies.some(x=>typeof x!=='string')||!/^\w{64}$/.test(trainingHash))throw Error('Preview contract');
 const start=performance.now(),anchor=G.rankPlans(ownTeam,foeSpecies)[0].order,deadlineAt=start+budgetMs,initialMs=performance.now()-start;
 return new Promise(resolve=>{
  let done=false,progress={games:0,calls:0},timer;
  const worker=new Worker(__filename,{workerData:{ownTeam,foeSpecies,deadlineAt,trainingHash}});
  function finish(r){
    if(done)return;done=true;clearTimeout(timer);
    const decisionMs=performance.now()-start;
    const deadline=decisionMs>=budgetMs||progress.failure==='Rollout deadline';
    if(deadline)r=null;
    // Kill obsolete computation and never publish partial evidence. The chosen
    // output is fixed before teardown; separately report teardown cost.
    if(r&&r.anchor!==anchor)r=null;
    const result=r?{...r,deadline:false}:{
      anchor,order:anchor,reason:deadline?'deadline-stock-fallback':'worker-stock-fallback',games:progress.games,calls:progress.calls,deadline,
      ...(progress.stage==='screen-complete'?{screenRows:progress.screenRows}:{}),...(progress.failure?{failure:progress.failure}:{}),callsLowerBound:true,acceptance:false};
    worker.terminate().catch(()=>{}).finally(()=>resolve({...result,initialMs,decisionMs,totalMs:performance.now()-start}));
  }
  timer=setTimeout(()=>finish(null),Math.max(0,deadlineAt-performance.now()));
  worker.on('message',m=>{if(m.type==='complete')finish(m.result);else if(m.type==='failure'){progress.failure=String(m.error);finish(null);}else if(m.type==='progress'){progress={...progress,...m.report};}});
  worker.on('error',e=>{progress.failure=e.message;finish(null);});worker.on('exit',()=>finish(null));
 });
}
if(!isMainThread){try{if(keys(workerData)!=='deadlineAt/foeSpecies/ownTeam/trainingHash')throw Error('Unknown request fields');const r=compute(workerData,report=>parentPort.postMessage({type:'progress',report}));parentPort.postMessage({type:'complete',result:r});}catch(e){parentPort.postMessage({type:'failure',error:e.message});}}
module.exports={acceptable,contexts,choose};
