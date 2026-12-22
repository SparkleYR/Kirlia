'use strict';
// Profile ONE saved postgame/dev public forecast; no camera, cloud or battle endpoint.
const fs=require('node:fs'),path=require('node:path'),inspector=require('node:inspector');
const {performance}=require('node:perf_hooks');
const {runPolicy}=require('./clock_policy.cjs');
const {Session}=inspector;
function cpuFrames(profile) {
 const nodes=new Map(profile.nodes.map(n=>[n.id,n.callFrame])),totals=new Map();
 let total=0;
 for(let i=0;i<(profile.samples||[]).length;i++){
  const f=nodes.get(profile.samples[i]);if(!f)continue;
  const t=profile.timeDeltas?.[i]||0, key=[path.basename(f.url||'native'),f.functionName||'(anonymous)'].join(':');
  totals.set(key,(totals.get(key)||0)+t);total+=t;
 }
 return [...totals].sort((a,b)=>b[1]-a[1]).slice(0,12).map(([frame,microseconds])=>({frame,profile_sample_ms:microseconds/1000,share:total?microseconds/total:null}));
}
async function profile(request,arm){
 const s=new Session();s.connect();
 const post=(k,o={})=>new Promise((res,rej)=>s.post(k,o,(e,v)=>e?rej(e):res(v)));
 try{
  await post('Profiler.enable'); await post('Profiler.start');
  const started=performance.now(),milestones=[];
  const result=runPolicy(request,arm,row=>milestones.push({stage:row.stage,elapsed_ms:performance.now()-started,nodes:row.nodes}),{maxChoose:8192});
  const wall=performance.now()-started,{profile:raw}=await post('Profiler.stop');
  return {arm,wall_ms:wall,nodes:result.nodes,stage:result.stage,reason:result.reason,worlds:request.scenarios.length,
   milestones,stats:result.stats,sampled_cpu:cpuFrames(raw),note:'Synchronous offline development profile, no clock cutoff or display latency; self-time samples include runtime, not additive inclusive attributions.'};
 }finally{s.disconnect();}
}
if(require.main===module){
 const [file,arm]=process.argv.slice(2);if(!file||!['actor','staged','combined','independent','search-only'].includes(arm))throw Error('Usage: node tools/profile_clock_position.cjs development-request.jsonl arm');
 const row=JSON.parse(fs.readFileSync(file,'utf8').trim());
 profile(row.request||row,arm).then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(String(e));process.exitCode=1;});
}
module.exports={profile,cpuFrames};
