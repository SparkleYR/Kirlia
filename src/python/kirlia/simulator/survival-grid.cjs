'use strict';
// Same matched replies and acceptance thresholds for practice and live simulations.
const uniq=a=>[...new Set(a.filter(Boolean))];
function replies(o){
 // Reserve a slot for two sources of simultaneous damage. A guard + attack
 // or single highest-ranked line does not cover a coordinated double spread.
 return uniq([o.ranked[0],o.ranked.find(c=>o.parts(c).every(x=>x.spread)),
   o.ranked.find(c=>o.parts(c).every(x=>x.attack)),
   ...[0,1].map(j=>o.ranked.find(c=>o.parts(c)[j].tempo&&o.parts(c)[1-j].attack)),
   o.def.find(c=>o.parts(c).some(x=>x.guard)&&o.parts(c).some(x=>x.attack))]);
}
function candidates(o,inc){
 const out=[inc,o.ranked[0]];
 for(let j=0;j<2;j++){
  out.push(o.def.find(c=>o.parts(c)[j].guard&&o.parts(c)[1-j].attack));
  out.push(o.def.find(c=>o.parts(c)[j].pivot&&o.parts(c)[1-j].attack));
 }
 out.push(o.def.find(c=>o.parts(c).some(x=>x.screen||x.first)&&o.parts(c).some(x=>x.attack&&!x.first)));
 return uniq(out);
}
function catastrophe(c){return c.own>=2&&c.own>c.foe;}
function mitigates(base,test){
 if(base.length!==test.length||!base.length)return false;
 // A benefit on one sampled reply cannot transfer a new double loss to a different reply.
 const sum=(a,fun)=>a.reduce((n,c)=>n+Number(fun(c)),0);
 return test.every((c,i)=>(!catastrophe(c)||catastrophe(base[i]))&&
  // Don't save HP by forgoing a KO that denied the opponent speed control.
  // The unseen backline also benefits from that control past our horizon.
  !(c.foe<base[i].foe&&(c.newTempo||[]).some(t=>!(base[i].newTempo||[]).includes(t))))&&
  sum(test,catastrophe)<sum(base,catastrophe)&&sum(test,c=>c.own)<=sum(base,c=>c.own);
}
function survival({b,cmd,known,check,ours,opp,advance,follow}){
 const cols=replies(opp),rows=candidates(ours,cmd);
 if(cols.length===0||rows.length<2)return null;
 const branches=cols.flatMap(col=>[0,1].map(seed=>({col,seed})));
 const root=row=>branches.map(({col,seed})=>advance(b,row,col,seed,known,check));
 const base=root(cmd),bad=base.some(catastrophe);
 if(!bad)return {tested:branches.length,threat:false,best:cmd};
 // Only compare complete matched grids. Penalize an unanswered double KO, not
 // any faint in isolation. A sound trade or immediate win remains available.
 const summarize=z=>{const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const u=z.map(c=>c.v-.60*(c.own===2&&c.foe<2));return .65*mean(u)+.35*Math.min(...u);};
 const grid=rows.map((r,i)=>i?root(r):base);
 const rootScores=grid.map(summarize),order=rows.map((_,i)=>i).sort((j,k)=>rootScores[k]-rootScores[j]);
 const idx=order.find(i=>i&&mitigates(base,grid[i]));if(!idx||rootScores[idx]<=rootScores[0]+.15)return {tested:grid.length*branches.length,threat:true,best:cmd,rows:rows.length,replies:cols.length};
 const scores=[0,idx].map(i=>summarize(grid[i].map(c=>({...c,v:follow(c,known,check)}))));
 const better=scores[1]>scores[0]+.1;
 return {tested:(grid.length+2)*branches.length,threat:true,best:better?rows[idx]:cmd,rows:rows.length,replies:cols.length,
  root_delta:rootScores[idx]-rootScores[0],follow_delta:scores[1]-scores[0],baseline_unanswered_double:base.filter(c=>c.own===2&&c.foe<2).length,
  alternative_unanswered_double:grid[idx].filter(c=>c.own===2&&c.foe<2).length};
}
module.exports={replies,candidates,mitigates,survival};
