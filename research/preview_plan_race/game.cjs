'use strict';
const A=require('../../tools/offline_arena.cjs'),P=require('./policy.cjs'),{stream}=require('../../src/python/kirlia/simulator/md_actions.cjs'),preview=require('../../src/python/kirlia/simulator/md_preview.cjs'),weights=preview.validate(require('../../src/python/kirlia/resources/md-preview.json')),{sha}=require('./common.cjs');
const owner=A.runtime(),sim=owner.sim,dex=sim.Dex.mod('champions');
const now=()=>performance.now();
function battle(teams,seed,swap){
 const rows=teams.map((team,i)=>({name:i?'Opponent':'Focal',team:structuredClone(team)}));if(swap)rows.reverse();
 return new sim.Battle({formatid:A.FORMAT,seed:[987,seed%65536,1321,Math.imul(seed,571)&65535],send(){},p1:rows[0],p2:rows[1]});
}
function rankPlans(own,foeSpecies){
 // Public species only. A same-team scratch preview supplies the native own
 // stats. There is never a true opposing registration in this input.
 const b=battle([own,own],111,false);try{
 const f=foeSpecies.map(n=>dex.species.get(n));if(f.length!==6||f.some(m=>!m.exists))throw Error('Invalid public roster');
 const d=preview.encode(dex,b.p1.pokemon,f),r=preview.choose(d,weights);
 const rows=preview.actions.map((a,i)=>({order:a.map(x=>x+1).join(''),score:r.logits[i],i})).sort((a,b)=>b.score-a.score||a.i-b.i);
 if(rows[0].order!==r.order)throw Error('Stock anchor tie order');
 return rows;}finally{b.destroy();}
}
const lead=o=>o.slice(0,2).split('').sort().join(''),four=o=>o.split('').sort().join('');
function candidates(ranked,cap=5){
 const pool=[],add=row=>{if(row&&!pool.some(x=>x.order===row.order))pool.push(row)},a=ranked[0],diff=(a,b)=>[...a].filter(x=>!b.includes(x)).length;
 add(a);add(ranked.find(x=>four(x.order)!==four(a.order)&&lead(x.order)===lead(a.order)));
 add(ranked.find(x=>four(x.order)===four(a.order)&&lead(x.order)!==lead(a.order)));
 add(ranked.find(x=>four(x.order)!==four(a.order)&&diff(lead(x.order),lead(a.order))===2));
 add(ranked.find(x=>four(x.order)!==four(a.order)&&lead(x.order)!==lead(a.order)&&!pool.some(y=>lead(x.order)===lead(y.order)||four(x.order)===four(y.order))));
 for(const r of ranked){if(pool.length>=cap)break;if(!pool.some(p=>lead(p.order)===lead(r.order)&&four(p.order)===four(r.order)))add(r);}
 return pool.slice(0,cap).map(r=>r.order);
}
function terminal(teams,orders,modes,seed,swap,{tape=false,deadline=Infinity}={}){
 const b=battle(teams,seed,swap),mapping=swap?[1,0]:[0,1],rng=[stream(seed*173+8231),stream(seed*173+2)],steps=[],begin=now();let n=0,calls=0;
 try{
  while(!b.ended&&n<240&&b.turn<100){
   if(now()>=deadline)throw Error('Rollout deadline');
   const state=b.sides.map(s=>s.requestState||''),cmd=[null,null];
   for(let i=0;i<2;i++){if(!state[i])continue;const j=mapping[i];cmd[i]=state[i]==='teampreview'?'team '+orders[j]:P.choose(owner,b,i,modes[j],rng[j]);}
   for(let i=0;i<2;i++)if(state[i]){calls++;if(!b.choose(b.sides[i].id,cmd[i]))throw Error('Native decision rejected: '+state[i]+' '+cmd[i]);}
   if(tape)steps.push({phase:state,commands:cmd});n++;
  }
  if(!b.ended)throw Error('Game censored: '+b.turn+' turns; no heuristic terminal value');
  const result={score:b.winner==='Focal'?1:b.winner==='Opponent'?0:.5,turns:b.turn,calls,ms:now()-begin};
  if(tape)Object.assign(result,{steps,sha:sha(JSON.stringify(A.publicLines(b))),winner:b.winner||'draw'});return result;
 }finally{b.destroy();}
}
function verify(teams,seed,swap,r){
 const b=battle(teams,seed,swap);try{for(const x of r.steps){if(b.ended||JSON.stringify(b.sides.map(s=>s.requestState||''))!==JSON.stringify(x.phase))throw Error('Replay phase mismatch');
 for(let i=0;i<2;i++)if(x.phase[i]&&!b.choose(b.sides[i].id,x.commands[i]))throw Error('Replay native rejection');}
 if(!b.ended||sha(JSON.stringify(A.publicLines(b)))!==r.sha)throw Error('Replay diverged');}finally{b.destroy();}
}
module.exports={owner,dex,battle,rankPlans,candidates,terminal,verify,lead,four};
