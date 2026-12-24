'use strict';
const {openingReject,terminalReject}=require('./prune.cjs'),G=require('./game-request.cjs'),H=require('./hypotheses.cjs'),fs=require('node:fs'),{sha}=require('../preview_plan_race/common.cjs'),{stream}=require('../../src/python/kirlia/simulator/md_actions.cjs');
const trainingBytes=fs.readFileSync(require('node:path').join(__dirname,'../../out/preview-training-clean.json')),trainingHash=sha(trainingBytes),training=H.fromTraining(JSON.parse(trainingBytes)),stage=(xs)=>xs.reduce((a,b)=>a+b,0)/xs.length;
function plans(worlds,own,seed){
 const rows=worlds.map(w=>G.rankPlans(w.team,own.map(m=>m.species))),fours=[...new Set(rows[0].map(x=>G.four(x.order)))];if(fours.length!==15)throw Error('missing possible identity');
 const screen=fours.map((f,i)=>{const w=i%worlds.length,r=rows[w].filter(z=>G.four(z.order)===f),a=r[0],style=i%2?'control':'pressure';return {world:w,four:f,order:G.flip((i%3===2?r.find(z=>G.lead(z.order)!==G.lead(a.order)):a).order,i%2,i%3===0),style,swap:Boolean(i%2),seed:(seed+i*1877+4201)%65536};});
 // Confirmation covers three DISTINCT identities selected by stock support,
 // not the candidate's simulated result. Within each use different leads,
 // independently varied hidden worlds, reply styles and native draw seeds.
 const selected=fours.filter((_,i)=>[0,5,10].includes(i)),confirm=[];
 for(const [j,f] of selected.entries())for(let w=0;w<worlds.length;w++){
  const rs=rows[w].filter(x=>G.four(x.order)===f),a=rs[0],b=rs.find(x=>G.lead(x.order)!==G.lead(a.order)&&![...G.lead(x.order)].some(y=>G.lead(a.order).includes(y)))||rs[1];
  confirm.push({world:w,four:f,order:G.flip((w?b:a).order,w,j%2),style:w?'reserve':'pressure',swap:Boolean((j+w)%2),seed:(seed+57703+j*1913+w*11939)%65536});}
 return {screen,confirm};
}
function runPolicy(q,arm,emit,opt){
 if(arm!=='preview-breadth-scripted'||q.trainingHash!==trainingHash||Object.keys(q).sort().join('|')!=='anchor|foeSpecies|ownTeam|trainingHash')throw Error('unsupported request');const started=performance.now(),deadline=started+Math.max(0,Math.min(opt.softMs,opt.remainingMsAtDispatch??Infinity)-35),cap=opt.maxChoose;
 let nodes=0,original=G.sim.Side.prototype.choose;const a=q.anchor,stats={nativeCalls:0,allIdentities:15,sourceWorlds:0,screen:[],confirmation:[],censored:0,plans:[],complete:false,replayRows:[],eliminated:[],openingRuns:0,terminalRuns:0,openingPlanned:0,avoidedByProof:0,terminalAvoidedByProof:0,visibleRejectsInCompletedRuns:0};
 const check=()=>{if(performance.now()>=deadline)throw Error('soft clock');};
 G.sim.Side.prototype.choose=function(...args){check();if(nodes>=cap)throw Error('native cap');nodes++;opt.onNode?.();return original.apply(this,args);};
 const sig=(why,order=a,full=false)=>{stats.nativeCalls=nodes;stats.complete=full;const v={actions:[{order}],reason:why,complete:full,nodes,stats};emit(v);return v;};
 try{
  const ranked=G.rankPlans(q.ownTeam,q.foeSpecies),cs=G.candidates(ranked);if(cs[0]!==a)throw Error('mismatched incumbent');stats.plans=cs;
  const seed=parseInt(sha(JSON.stringify({own:q.ownTeam,species:q.foeSpecies,salt:'7aa-breadth-dev4'})).slice(0,8),16)%65536,ws=H.generate(training,q.foeSpecies,stream(seed^91),2);stats.sourceWorlds=ws.length;stats.donorOverlaps=ws.map(x=>x.donorOverlap);
  const grid=plans(ws,q.ownTeam,seed);stats.confirmationSchedule=grid.confirm;stats.screenSchedule=grid.screen;sig('public source preparation');
  const trial=(plan,c,opening)=>{const v=G.run([q.ownTeam,ws[c.world].team],[plan,c.order],[{kind:'script',style:'balanced'},{kind:'script',style:c.style}],c.seed,c.swap,{opening,deadline});stats.visibleRejectsInCompletedRuns+=v.rejected;return v;};
  let remaining=cs.slice(1),rows=0;stats.openingPlanned=cs.length*grid.screen.length;
  for(const c of grid.screen){const vals={};vals[a]=trial(a,c,true).opening;stats.openingRuns++;for(const p of remaining){vals[p]=trial(p,c,true).opening;stats.openingRuns++;}
   stats.screen.push({c,vals});rows++;const next=[];for(const p of remaining){const d=stats.screen.map(r=>r.vals[p]-r.vals[a]),proof=openingReject(d,grid.screen.length);if(proof){const skipped=grid.screen.length-rows;stats.eliminated.push({p,after:rows,skipped,proof});stats.avoidedByProof+=skipped;}else next.push(p);}
   remaining=next;sig('complete remaining opening blocks');
   if(!remaining.length){stats.avoidedByProof+=grid.screen.length-rows;return sig('all opening alternatives proved unable to pass',a,true);}
  }
  const z=remaining.map(p=>({p,values:stats.screen.map(r=>r.vals[p]-r.vals[a])})).map(r=>({...r,mean:stage(r.values),worst:Math.min(...r.values)}));
  stats.openingScores=z;const good=z.filter(r=>r.mean>=.08&&r.worst>=-.35).sort((x,y)=>y.mean-x.mean||x.p.localeCompare(y.p))[0];if(!good)return sig('no opening survivor',a,true);
  for(const c of grid.confirm){const vals={};for(const p of [a,good.p]){const w=trial(p,c,false);if(w.terminal===null)throw Error('censored full continuation');vals[p]=w.terminal;stats.terminalRuns++;}stats.confirmation.push({c,vals});sig('complete full-game pairs');
   const proof=terminalReject(stats.confirmation,grid.confirm,a,good.p);if(proof){stats.terminalProof={after:stats.confirmation.length,proof};stats.terminalAvoidedByProof=2*(grid.confirm.length-stats.confirmation.length);return sig('terminal rejection proved',a,true);}
  }
  const d=stats.confirmation.map(r=>r.vals[good.p]-r.vals[a]);if(stage(d)<.25)return sig('terminal confirmation gain below floor',a,true);
  for(const k of ['world','four','style','swap'])for(const v of new Set(grid.confirm.map(x=>x[k])))if(stage(d.filter((_,i)=>grid.confirm[i][k]===v))<0)return sig('terminal stratum conflict',a,true);
  return sig('conditional native confirmation',good.p,true);
 }catch(e){stats.censored+=Number(e.message==='censored continuation');return sig(e.message,a,false);}finally{G.sim.Side.prototype.choose=original;}
}
module.exports={runPolicy,plans,trainingHash};
