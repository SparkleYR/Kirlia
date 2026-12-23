'use strict';
// Fixed prospective, constructed simulator boards. Not game log reproductions.
const fs=require('node:fs'),{performance}=require('node:perf_hooks');
const {owner,rankPairs,realCommand}=require('./strategy_eval.cjs');
const {ClockWatchdog}=require('./clock_watchdog.cjs');
const {fixtures,position}=require('./endgame_guidance_fixtures.cjs');
const {make,rollout}=require('./endgame_guidance.cjs');
const {details}=require('./priority_v3_policy.cjs');
const {usable}=require('./practice_reply_search.cjs');
const mons=Object.fromEntries(fixtures.flatMap(f=>[...f.own,...f.opponent]).map(x=>[x.species,x]));
const mon=(species,ability,moves)=>({species,ability,moves,nature:'Adamant',evs:{atk:32,spe:32,hp:2}});
const emo=(id,n)=>({id,remaining:[n,n]});
const ps=mon('indeedeef','psychicsurge',['followme','protect','psychic']);
const king=mon('kingambit','defiant',['suckerpunch','kowtowcleave','protect','ironhead']);
const az=mon('azumarill','hugepower',['aquajet','playrough','protect','liquidation']);
const arm=mon('farigiraf','armortail',['psychic','protect','helpinghand','trickroom']);
const makeCase=(id,a,foe,hp,field={},opponentState={},sides={})=>({id,own:a,opponent:foe,hp,field,opponentState,sides});
const {rillaboom:r,heatran:h,sneasler:s,froslassmega:f,arcanine:a,garchomp:g,primarina:p,milotic:m}=mons;
const grass={terrain:emo('grassyterrain',2)},fresh={sneasler:{active_turns:0}};
const cases=[
 makeCase('grassy-fresh-denial',[r,s],[f,s],[[.12,.82],[.08,.94]],{...grass,weather:emo('snowscape',2)},fresh),
 makeCase('grassy-spent-denial',[r,h],[f,s],[[.17,.60],[.19,.70]],grass),
 makeCase('terrain-replaced',[r,s],[m,ps],[[.19,.63],[.16,.80]],{terrain:emo('psychicterrain',3)}),
 makeCase('room-last-turn',[az,h],[g,s],[[.21,.77],[.20,.79]],{trickroom:emo('trickroom',1)},fresh),
 makeCase('wind-fast-pair',[a,p],[s,m],[[.18,.64],[.22,.67]],{},{},{opponent:{tailwind:emo('tailwind',2)}}),
 makeCase('conditional-sucker',[king,p],[f,m],[[.22,.48],[.20,.76]],{weather:emo('snowscape',1)}),
 makeCase('team-priority-block',[az,g],[h,arm],[[.24,.59],[.24,.91]]),
 makeCase('no-emergency-control',[r,p],[s,h],[[.80,.72],[.75,.65]],grass,fresh),
];
const cfg={version:1,deadlineMs:3000,maxChoose:480,seats:[1,2],probes:[60013,60017],held:[65101,65111,65119,65123,65129,65141],styles:['aggressive','defensive','heuristic'],depth:24};
const mdul=a=>require.resolve(a==='lean'?'./practice_lean_reply_search.cjs':'./priority_v3_policy.cjs');
async function decide(arm,f){
 const {scenario,ledger}=position(owner,f,1),req={scenarios:[scenario],ledger,joint:true,depth:1},b=make(f,1);
 const w=new ClockWatchdog({policyModule:mdul(arm)});
 try{
  await w.warm();const leg=owner.legal(b,0),start=performance.now();
  const x=await w.decide({request:req,arm:'staged',options:{maxChoose:cfg.maxChoose},legal:leg,fallback:leg[0],map:a=>realCommand(b.p1,a),decisionStartedAt:start,deadlineAt:start+cfg.deadlineMs});
  if(!leg.includes(x.choice)||x.nodes_observed_at_cutoff>cfg.maxChoose)throw Error('Invalid choice/clock');
  return {choice:x.choice,stage:x.incumbent?.stage||null,verification:x.incumbent?.verification||null,nodes:x.nodes_observed_at_cutoff,lower:x.node_count_lower_bound,
   inferred:!x.fallback_used,expired:x.timed_out,totalMs:x.elapsed_ms,firstMs:x.events.find(e=>e.accepted)?.mapped_ms??null};
 }finally{b.destroy();await w.close();}
}
function reply(b,focus,k){
 const side=1-focus,legal=new Set(owner.legal(b,side));
 const r=rankPairs(b,b.sides[side],cfg.styles[k%3]).filter(v=>legal.has(v.choice));
 if(k%3===1){
  const pair=r.find(v=>{const a=details(b,side,v.choice);return a.some(x=>x.move==='protect')&&a.some(x=>x.move&&b.dex.moves.get(x.move).category!=='Status')});
  if(pair)return pair.choice;
 }
 if(k%3===2){
  const fo=r.find(v=>details(b,side,v.choice).some(x=>x.move==='fakeout'&&b.sides[side].active[x.slot].activeMoveActions===0));
  if(fo)return fo.choice;
 }
 return r[0]?.choice||[...legal][0];
}
async function trial(){
 const rows=[];
 for(const [i,f] of cases.entries()){
  const d={};
  for(const a of (i%2?['verify','lean']:['lean','verify']))d[a]=await decide(a,f);
  const held=[],tested=[];
  for(const seat of cfg.seats){
   const b=make(f,seat),side=seat-1;
   try{
    const {scenario}=position(owner,f,seat);
    const leg=new Set(usable(b,side,scenario)),choices=[...new Set([d.lean.choice,d.verify.choice])];if(choices.some(c=>!leg.has(c)))throw Error('Allocation not legal when mirrored');
    // Independently vary the ROOT own command under identical opponent command
    // and RNG; this is sensitivity, not part of selecting either displayed move.
    const alts=rankPairs(b,b.sides[side],'heuristic').filter(v=>leg.has(v.choice));
    const priority=c=>details(b,side,c).some(x=>{const mov=x.move&&b.dex.moves.get(x.move);return mov&&mov.category!=='Status'&&(mov.priority>0||mov.id==='grassyglide');});
    const probes=[...new Set([...choices,alts[0]?.choice,alts.find(r=>priority(r.choice))?.choice,alts.find(r=>!priority(r.choice))?.choice,
      alts.find(r=>details(b,side,r.choice).some(x=>x.move==='protect'))?.choice,alts.at(-1)?.choice].filter(Boolean))];
    let separated=false,unknown=0,n=0;
    for(const [j,seed] of cfg.probes.entries()){
     const foe=reply(b,side,j);
     const vals=probes.map(c=>rollout(b,side,c,foe,seed,cfg.depth,cfg.styles[j]).outcome);
     n+=vals.length;unknown+=vals.filter(x=>x===null).length;
     if(new Set(vals.filter(x=>x!==null)).size>1){separated=true;break;}
    }
    tested.push({seat,separated,unknown,n});
    for(const [j,seed] of cfg.held.entries()){
     const foe=reply(b,side,j),cache=new Map();
     for(const c of choices)cache.set(c,rollout(b,side,c,foe,seed,cfg.depth,cfg.styles[j%3]).outcome);
     held.push({seat,seed,lean:cache.get(d.lean.choice),verify:cache.get(d.verify.choice)});
    }
   }finally{b.destroy();}
  }
  rows.push({id:f.id,d,tested,held});console.error(f.id,d.lean.stage,d.verify.stage,held.length);
 }
 return {cfg,rows};
}
module.exports={cases,cfg,decide,reply,trial};
if(require.main===module)trial().then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1});
