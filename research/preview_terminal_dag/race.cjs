'use strict';
const fs=require('node:fs'),path=require('node:path'),G=require('./game.cjs'),H=require('../preview_breadth/hypotheses.cjs'),{terminalReject}=require('../preview_breadth/prune.cjs'),{DAG,hash}=require('./dag.cjs'),{sha}=require('../preview_plan_race/common.cjs'),{stream}=require('../../src/python/kirlia/simulator/md_actions.cjs'),sum=x=>x.reduce((s,v)=>s+v,0),mean=x=>sum(x)/x.length,eps=1e-12;
const bytes=fs.readFileSync(path.join(__dirname,'../../out/preview-training-clean.json')),trainingHash=sha(bytes),training=H.fromTraining(JSON.parse(bytes));
function schedule(worlds,own,salt){
 const all=worlds.map(w=>G.rankPlans(w.team,own.map(m=>m.species))),fours=[...new Set(all[0].map(x=>G.four(x.order)))];if(fours.length!==15)throw Error('incomplete identity support');
 const key=(f,j)=>Math.min(...all.map(row=>row.findIndex(r=>G.four(r.order)===f))),distance=(a,b)=>[...a].filter(x=>!b.includes(x)).length,selected=[];
 // Public scenario selection independent of terminal labels, maximize distinct
 // four coverage among high-stock-support candidates and alternate source.
 selected.push(G.four(all[0][0].order));const second=G.four(all[1][0].order);
 if(second!==selected[0])selected.push(second);
 while(selected.length<3){const x=fours.filter(f=>!selected.includes(f)).sort((a,b)=>Math.min(...selected.map(k=>distance(b,k)))-Math.min(...selected.map(k=>distance(a,k)))||key(a)-key(b)||a.localeCompare(b))[0];selected.push(x);}
 const cell=(f,j,w,band)=>{const arr=all[w].filter(r=>G.four(r.order)===f),a=arr[0],alt=arr.find(x=>G.lead(x.order)!==G.lead(a.order)&&![...G.lead(x.order)].some(y=>G.lead(a.order).includes(y)))||arr[1];return {four:f,world:w,order:G.flip((w?alt:a).order,Boolean(w),Boolean(j%2)),style:(w?'reserve':'pressure'),swap:Boolean((w+j)%2),seed:parseInt(hash(['terminal-contingency-cells',salt,band,f,w,j]).slice(0,8),16)%65536,band};};
 const sent=selected.flatMap((f,j)=>[cell(f,j,j%2,'sentinelA'),cell(f,j,1-j%2,'sentinelB')]);
 // Choose the least covered identity next, interleave source/lead/style. Fixed
 // order before simulated outcomes. All required identities remain explicit.
 const rest=fours.filter(f=>!selected.includes(f)).sort((a,b)=>key(a)-key(b)||a.localeCompare(b)).map((f,j)=>cell(f,j,j%2,'expansion'));
 return {sent,rest,all:fours,selected};
}
function gate(rows,a,b,full,fourMacro=false){
 if(rows.length!==full.length)return false;
 const ds=rows.map(r=>r.vals[b]-r.vals[a]);let overall=mean(ds);
 if(fourMacro)overall=mean([...new Set(full.map(c=>c.four))].map(f=>mean(ds.filter((_,i)=>rows[i].c.four===f))));
 if(overall<.25)return false;
 return ['world','four','style','swap'].every(k=>[...new Set(full.map(x=>x[k]))].every(v=>mean(ds.filter((_,i)=>rows[i].c[k]===v))>=0));
}
function runPolicy(q,arm,emit,opt){
 if(arm!=='terminal-dag-scripted'||q.trainingHash!==trainingHash||Object.keys(q).sort().join('|')!=='anchor|foeSpecies|ownTeam|trainingHash')throw Error('nonpublic preview request');
 const start=performance.now(),deadline=start+Math.max(0,Math.min(opt.softMs,opt.remainingMsAtDispatch??Infinity)-35),cap=opt.maxChoose,dag=new DAG(),stats={sentinel:[],expansion:[],eliminated:[],candidates:[],sourceWorlds:0,fullIdentityCount:15,allRepresented:0,pairedTerminalRuns:0,identityVisited:[],rejected:0,uncertainBuildTail:'unbounded',dag:null};
 const anchor=q.anchor,check=()=>{if(performance.now()>=deadline)throw Error('soft clock');};let nodes=0;const orig=G.sim.Side.prototype.choose;G.sim.Side.prototype.choose=function(...args){check();if(nodes>=cap)throw Error('native cap');nodes++;opt.onNode?.();return orig.apply(this,args);};
 const sig=(reason,complete=false,order=anchor)=>{stats.dag=dag.metrics();const v={actions:[{order}],reason,complete,nodes,stats};emit(v);return v;};
 try{const r=G.rankPlans(q.ownTeam,q.foeSpecies),candidates=G.candidates(r);if(candidates[0]!==anchor)throw Error('stock mismatch');stats.candidates=candidates;
  const salt=hash(['terminal-preview-hypotheses-v1',q.ownTeam,q.foeSpecies]),rng=stream(parseInt(salt.slice(0,8),16)),worlds=H.generate(training,q.foeSpecies,rng,2);stats.sourceWorlds=worlds.length;stats.donorOverlap=worlds.map(w=>w.donorOverlap);const grid=schedule(worlds,q.ownTeam,salt),all=[...grid.sent,...grid.rest];stats.allIdentities=grid.all;stats.sentinelPlan=grid.sent;stats.expansionPlan=grid.rest;stats.allRepresented=grid.all.length;sig('linked public identity schedule');
  function trial(p,c){check();const z=G.run([q.ownTeam,worlds[c.world].team],[p,c.order],[{kind:'script',style:'balanced'},{kind:'script',style:c.style}],c.seed,c.swap,{deadline,dag});if(z.terminal===null)throw Error('censored terminal');stats.pairedTerminalRuns++;stats.rejected+=z.rejected;return z.terminal;}
  let active=candidates.slice(1);
  for(const c of grid.sent){const vals={[anchor]:trial(anchor,c)};for(const p of active)vals[p]=trial(p,c);stats.sentinel.push({c,vals});if(!stats.identityVisited.includes(c.four))stats.identityVisited.push(c.four);
   const retained=[];for(const p of active){const proof=terminalReject(stats.sentinel,grid.sent,anchor,p);if(proof)stats.eliminated.push({p,stage:'sentinel',after:stats.sentinel.length,proof});else retained.push(p);}active=retained;sig('paired terminal sentinel blocks');
   if(!active.length)return sig('all sentinel alternatives impossible',true);
  }
  active=active.filter(p=>gate(stats.sentinel,anchor,p,grid.sent,false)).sort((a,b)=>mean(stats.sentinel.map(r=>r.vals[b]-r.vals[anchor]))-mean(stats.sentinel.map(r=>r.vals[a]-r.vals[anchor]))||candidates.indexOf(a)-candidates.indexOf(b));
  if(!active.length)return sig('no complete terminal sentinel survivor',true);const candidate=active[0];stats.challenger=candidate;stats.selectedBy=grid.selected;sig('complete terminal sentinel selected');
  for(const c of grid.rest){const vals={[anchor]:trial(anchor,c),[candidate]:trial(candidate,c)};stats.expansion.push({c,vals});stats.identityVisited.push(c.four);sig('paired terminal identity expansion');
   if(vals[candidate]<vals[anchor]){stats.eliminated.push({p:candidate,stage:'expansion',after:stats.expansion.length,proof:{criterion:'negative final cell for this identity',identity:c.four,delta:vals[candidate]-vals[anchor]}});return sig('expansion identity harm',true);}
   const observed=[...stats.sentinel,...stats.expansion],known=[...new Set(observed.map(r=>r.c.four))],sm=sum(known.map(f=>mean(observed.filter(r=>r.c.four===f).map(r=>r.vals[candidate]-r.vals[anchor])))),upper=(sm+15-known.length)/15;
   if(upper<.25-eps){stats.eliminated.push({p:candidate,stage:'expansion',after:stats.expansion.length,proof:{criterion:'best all remaining identity macro below floor',upper}});return sig('terminal identity gain impossible',true);}
  }
  if(!gate([...stats.sentinel,...stats.expansion],anchor,candidate,all,true))return sig('full terminal identity gate failed',true);
  return sig('conditional complete terminal identity gate',true,candidate);
 }catch(e){return sig(e.message);}finally{G.sim.Side.prototype.choose=orig;}
}
module.exports={runPolicy,schedule,gate,trainingHash};
