'use strict';
// Self-contained native simulated M-D games; no captures, ladder access or external inputs.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const {runtime,FORMAT,publicLines}=require('../../tools/offline_arena.cjs');
const {value}=require('../../src/python/kirlia/simulator/live-model.cjs');
const {command,stream,style}=require('../../src/python/kirlia/simulator/md_actions.cjs');
const frozen=require('../../src/python/kirlia/resources/md-manual-actor.json');
const F=require('./features.cjs');
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const cfg={version:'value-dev-pilot-1',base:'4988660a70ea60b416a34816a17a4d69d385ec79',native:'362d3972f02ecc7a1cf69de7d4415e37754202df',train:32,calibrate:12,evaluate:16,repeats:12,maxRequests:500};
const shuffle=(xs,r)=>{xs=[...xs];for(let i=xs.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[xs[i],xs[j]]=[xs[j],xs[i]];}return xs;};
const id=x=>x.toLowerCase().replace(/[^a-z0-9]/g,'');
function fours(xs){const out=[];for(let i=0;i<6;i++)for(let j=i+1;j<6;j++)for(let k=j+1;k<6;k++)for(let l=k+1;l<6;l++)out.push([xs[i],xs[j],xs[k],xs[l]].map(m=>id(m.species)).sort().join('/'));return out;}
function panel(owner){
 const rows=require('../../tests/fixtures/competitive/md-synthetic-v1.json').rosters.filter(r=>r.split==='development');
 const pool=Array.from(new Map(rows.flatMap(r=>r.team).map(m=>[sha(m),m])).values()),random=stream(915682),seen=new Set(),groups=[];
 for(const [split,count] of Object.entries(cfg).filter(([k])=>['train','calibrate','evaluate'].includes(k))){
  for(let g=0;g<count;g++){const teams=[];
   for(let i=0;i<2;i++){let success=false;for(let a=0;a<5000&&!success;a++){
    const s=[],species=new Set(),items=new Set();
    for(const m of shuffle(pool,random)){if(s.length===6)break;const sp=id(m.species),it=id(m.item||'');if(species.has(sp)||it&&items.has(it))continue;s.push(m);species.add(sp);if(it)items.add(it);}
    const combos=fours(s);if(combos.some(k=>seen.has(k))||!owner.team(s).valid)continue;
    combos.forEach(k=>seen.add(k));teams.push(s);success=true;
   }if(!success)throw Error('Cannot create nonoverlapping selected fours');}
   groups.push({group:groups.length,split,teams});
  }
 }
 return groups;
}
function make(owner,teams,seed){
 return new owner.sim.Battle({formatid:FORMAT,seed:[307,seed,3779,seed*4051%65536],send(){},p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])}});
}
function appendStep(b,cs){
 const pending=b.sides.map(s=>!!s.requestState);
 for(let i=0;i<2;i++)if(pending[i]&&!b.choose(b.sides[i].id,cs[i]))throw Error('Replay rejected '+cs[i]+': '+b.sides[i].choice.error);
}
function run(owner,row,repeat,options={}){
 const seed=(options.start??17001)+row.group*(options.repeats??cfg.repeats)+repeat,teams=repeat%2?[...row.teams].reverse():row.teams;
 const b=make(owner,teams,seed),ordering=stream(73811+seed);
 const bring=teams.map(()=>shuffle([1,2,3,4,5,6],ordering).slice(0,4).join(''));
 const kinds=['actor','heuristic'],styleIds=[kinds[Math.floor(repeat/2)%2],kinds[Math.floor(repeat/4)%2]];
 if(repeat%2)styleIds.reverse();
 const agents=styleIds.map((k,i)=>{const r=stream(31415+seed*61+i),s=style(r);return {r,s,actor:k==='actor'?{policy:frozen,sample:false,decisions:0,changed:0}:null};});
 const steps=[],states=[];let defaults=0;
 try {
  steps.push(bring.map(s=>'team '+s));appendStep(b,steps[0]);
  while(!b.ended&&steps.length<cfg.maxRequests){
   // Never let state-reading simulator callbacks or rejected proposal probes
   // perturb the authoritative battle PRNG. Use an independent fixed analysis stream.
   const work=owner.clone(b);work.prng=new owner.sim.PRNG([593,1217,2383,2903]);
   try{
   const phase=work.sides.map(s=>s.requestState),prefix=publicLines(b);
   if(phase.every(s=>s==='move')){
    if(options.encode)states.push(options.encode(work,prefix,teams));
    else {
    const teacher=F.teacherVector(work),student=[],unsupported=[];
    for(let i=0;i<2;i++){try{const v=F.publicView(b.dex,prefix,F.declassifyOwn(work.sides[i]),teams[i],i);student.push(F.studentVector(b.dex,v));}
     catch(e){if(!String(e.message).startsWith('Unresolved public identity/field:')&&!String(e.message).startsWith('Cannot represent opposing public four'))throw e;student.push(null);unsupported.push([i,e.message]);}}
    states.push({turn:b.turn,teacher,student,unsupported,value:value(work,{own:true,opponent:true})});
    }
   }
   const cs=work.sides.map((s,i)=>!phase[i]?null:command(work,s,agents[i].r,agents[i].s,phase[i]==='move'?agents[i].actor:null));
   for(let i=0;i<2;i++)if(phase[i]&&(!work.sides[i].choose(cs[i])||!work.sides[i].isChoiceDone())){defaults++;cs[i]='default';}
   appendStep(b,cs);
   steps.push(cs);
   }finally{work.destroy();}
  }
  if(!b.ended)throw Error('Censored game; no training label at '+seed);
  const protocol=publicLines(b),winner=b.winner==='A'?1:b.winner==='B'?0:b.winner?NaN:.5;
  if(!Number.isFinite(winner)||!protocol.some(l=>l==='|tie'||l==='|win|'+b.winner))throw Error('Unverified terminal label');
  const replay=make(owner,teams,seed);
  try {for(const cs of steps)appendStep(replay,cs);if(!replay.ended||replay.winner!==b.winner||sha(publicLines(replay))!==sha(protocol))throw Error('Replay mismatch');}finally{replay.destroy();}
  return {schema:options.version??cfg.version,group:row.group,split:row.split,seed,styleIds,roster:teams.map(s=>s.map(m=>id(m.species)).sort().join('/')),bring,steps,turns:b.turn,winner,defaults,protocol,states};
 }finally{b.destroy();}
}
if(require.main===module){
 const owner=runtime(),rows=panel(owner);if(owner.runtime.revision!==cfg.native)throw Error('Wrong simulator');
 const [mode,arg,b,c]=process.argv.slice(2);
 if(mode==='--manifest'){fs.writeFileSync(arg,JSON.stringify({cfg,names:F.NAMES,groups:rows},null,2)+'\n');}
 else if(mode==='--shard'){
  const [i,n]=[Number(arg),Number(b)];if(!Number.isInteger(i)||!Number.isInteger(n)||i<0||i>=n)throw Error('Usage: --shard INDEX COUNT [MAX-GROUP]');
  for(const row of rows){if(row.group%n!==i||c&&row.group>=Number(c))continue;for(let j=0;j<cfg.repeats;j++)process.stdout.write(JSON.stringify(run(owner,row,j))+'\n');}
 }else throw Error('Use --manifest FILE or --shard INDEX COUNT [MAX-GROUP]');
}
module.exports={cfg,panel,make,run,appendStep,fours};
