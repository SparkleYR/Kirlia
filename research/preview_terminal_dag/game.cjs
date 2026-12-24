'use strict';
const N=require('../preview_breadth/native.cjs'),P=require('../preview_breadth/scripted-request.cjs'),preview=require('../../src/python/kirlia/simulator/md_preview.cjs'),weights=preview.validate(require('../../src/python/kirlia/resources/md-preview.json')),{stream}=require('../../src/python/kirlia/simulator/md_actions.cjs'),{sha}=require('../preview_plan_race/common.cjs');
const {frame,DAG}=require('./dag.cjs');
const {owner,sim,dex,FORMAT,publicLines}=N,{menu,ownRequest,visibleUpdate}=require('../preview_breadth/raw-menu.cjs');
function battle(teams,seed,swap){const p=teams.map((team,i)=>({name:i?'Opponent':'Focal',team:structuredClone(team)}));if(swap)p.reverse();return new sim.Battle({formatid:FORMAT,seed:[1117,seed%65536,2269,Math.imul(seed,571)&65535],send(){},p1:p[0],p2:p[1]});}
const four=o=>o.split('').sort().join(''),lead=o=>o.slice(0,2).split('').sort().join('');
function rankPlans(own,foe){const b=battle([own,own],11,false);try{const fs=foe.map(n=>dex.species.get(n));if(fs.length!==6||fs.some(x=>!x.exists))throw Error('unverified public six');const enc=preview.encode(dex,b.p1.pokemon,fs),p=preview.choose(enc,weights);
 const rs=preview.actions.map((x,i)=>({order:x.map(n=>n+1).join(''),score:p.logits[i],i})).sort((a,b)=>b.score-a.score||a.i-b.i);
 if(rs[0].order!==p.order)throw Error('stock anchor mismatch');return rs;}finally{b.destroy();}}
const flip=(o,front,back)=>(front?o[1]+o[0]:o.slice(0,2))+(back?o[3]+o[2]:o.slice(2));
const rawOrders=rs=>[...new Set(rs.flatMap(r=>[r.order,flip(r.order,1,0),flip(r.order,0,1),flip(r.order,1,1)]))];
function candidates(rs){const a=rs[0],choices=[a,rs.find(x=>four(x.order)!==four(a.order)&&lead(x.order)===lead(a.order)),rs.find(x=>four(x.order)===four(a.order)&&lead(x.order)!==lead(a.order)),rs.find(x=>four(x.order)!==four(a.order)&&![...lead(x.order)].some(y=>lead(a.order).includes(y)))];
 return [...new Set([...choices.filter(Boolean).map(x=>x.order),flip(a.order,1,1)])];}
function select(b,i,policy,team,dag,last){
 if(policy.kind!=='script')throw Error('provider not qualified in this feasibility harness');
 const f=frame({publicLines:publicLines(b),request:b.sides[i].activeRequest,ownRegistration:team,seat:i,policy:policy.kind+':'+policy.style}),k=dag.digest(f);
 // Policy jitter depends on public observation only; no actual game seed,
 // source-world ID or hidden opponent chosen command enters this tie-break.
 const cmd=P.choose(owner,b,i,policy.style,stream(parseInt(k.slice(0,8),16)));
 last[i]=dag.observe(f,cmd,last[i]);return cmd;
}
function submit(b,i,cmd,retry,check=()=>{}){
 // A single true submission reveals only the acting side's restricted native
 // updated request. No cloned authoritative opponent or hidden exact menu.
 const before=ownRequest(b.sides[i].activeRequest,i),pre=menu(before);if(!pre.includes(cmd))throw Error('outside visible own request');
 const prefix=JSON.stringify(publicLines(b));check();
 if(b.choose(b.sides[i].id,cmd))return {accepted:cmd,attempts:[{cmd,ok:true}]};
 const after=ownRequest(b.sides[i].activeRequest,i),proof=visibleUpdate(before,after,cmd);
 if(JSON.stringify(publicLines(b))!==prefix)throw Error('public state changed at rejection');
 const next=retry(after);if(!menu(after).includes(next))throw Error('invalid updated own-request choice');check();
 if(!b.choose(b.sides[i].id,next))throw Error('second native rejection');
 return {accepted:next,attempts:[{cmd,ok:false,proof},{cmd:next,ok:true}]};
}
function run(teams,orders,policies,seed,swap,{deadline=Infinity,opening=false,tape=false,dag=new DAG()}={}){
 const b=battle(teams,seed,swap),mapping=swap?[1,0]:[0,1],rng=[stream(seed*173+8231),stream(seed*173+2)],steps=[],last=[null,null];let n=0,rejected=0;const check=()=>{if(performance.now()>=deadline)throw Error('soft clock');};
 try{while(!b.ended&&n<220&&b.turn<100){
  check();if(opening&&b.turn>=2&&b.requestState==='move')break;
  const phase=b.sides.map(s=>s.requestState||''),cmd=[null,null];for(let i=0;i<2;i++)if(phase[i]){const j=mapping[i];cmd[i]=phase[i]==='teampreview'?'team '+orders[j]:select(b,i,policies[j],teams[j],dag,last);}
  const attempts=[[],[]];for(let i=0;i<2;i++){check();if(phase[i]){const j=mapping[i],r=submit(b,i,cmd[i],()=>select(b,i,policies[j],teams[j],dag,last),check);attempts[i]=r.attempts;cmd[i]=r.accepted;rejected+=r.attempts.filter(x=>!x.ok).length;}}
  if(tape)steps.push({phase,cmd,attempts});n++;
 }
 const isEnded=b.ended,terminal=isEnded?(b.winner==='Focal'?1:b.winner==='Opponent'?0:.5):null;
 if(!isEnded&&!opening)throw Error('censored continuation');
 const material=s=>s.pokemon.reduce((n,m)=>n+(m.fainted?0:m.hp/m.maxhp),0)/4,alive=s=>s.pokemon.filter(m=>!m.fainted&&m.hp>0).length/4;
 const own=b.sides[swap?1:0],opp=b.sides[swap?0:1],v={terminal,turn:b.turn,rejected,opening:isEnded?2*terminal-1:.7*(material(own)-material(opp))+.3*(alive(own)-alive(opp))};
 if(tape)Object.assign(v,{steps,sha:sha(JSON.stringify(publicLines(b))),winner:b.winner||null});
 return v;
 }finally{b.destroy();}}
function verify(teams,seed,swap,r){const b=battle(teams,seed,swap);try{for(const x of r.steps){
 if(JSON.stringify(b.sides.map(s=>s.requestState||''))!==JSON.stringify(x.phase))throw Error('replay phase mismatch');
 for(let i=0;i<2;i++)if(x.phase[i])for(const a of x.attempts[i]){
  const before=ownRequest(b.sides[i].activeRequest,i);if(!menu(before).includes(a.cmd))throw Error('replay command absent from public raw menu');
  if(b.choose(b.sides[i].id,a.cmd)!==a.ok)throw Error('replay submit status mismatch');
  if(!a.ok&&JSON.stringify(visibleUpdate(before,b.sides[i].activeRequest,a.cmd))!==JSON.stringify(a.proof))throw Error('replay restrictive request proof diverged');
 }
 }if(sha(JSON.stringify(publicLines(b)))!==r.sha)throw Error('replay diverged');}finally{b.destroy();}}
module.exports={...N,battle,rankPlans,candidates,four,lead,flip,rawOrders,run,verify,submit,select};
