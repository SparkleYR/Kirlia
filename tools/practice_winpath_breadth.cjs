'use strict';
// New nomination only. Preserve the old evaluator, worker contract, incumbent,
// deadline and confirmation thresholds. No move-name veto or Protect reward.
const {runWithNominees}=require('./practice_winpath_policy.cjs');
const {nativeLegal}=require('./practice_progress_policy.cjs');
const {rankPairs}=require('./strategy_eval.cjs');
function broader(b,anchor){
 const legal=nativeLegal(b,0);if(legal.length<=8)return [...new Set([anchor,...legal])];
 const valid=new Set(legal),styles=['aggressive','heuristic','defensive'].map(k=>rankPairs(b,b.p1,k).map(r=>r.choice).filter(c=>valid.has(c)));
 const order=[...new Set([...styles[1],...styles[0],...styles[2],...legal])];
 const rows=[anchor],signals=new Set(),cache=new Map();
 function describe(c){
  if(cache.has(c))return cache.get(c);
  const p=c.split(', ').map((v,j)=>{const [type,num,...flags]=v.split(' ');
   if(type!=='move')return {type,action:type+':'+num,loc:'',fast:false};
   const m=b.dex.moves.get(b.p1.activeRequest.active[j].moves[+num-1].id),loc=flags.find(x=>/^-?[12]$/.test(x))??'auto';
   const fast=m.category!=='Status'&&(m.priority>0||(m.id==='grassyglide'&&b.field.terrain==='grassyterrain'&&b.p1.active[j].isGrounded()));
   return {type,action:m.id,loc,fast};
  });cache.set(c,p);return p;
 }
 const keys=c=>describe(c).flatMap((x,j)=>[j+':act:'+x.action,j+':loc:'+x.loc,j+':joint:'+x.action+':'+x.loc]);
 const add=c=>{if(!c||rows.includes(c)||rows.length>=8)return;rows.push(c);keys(c).forEach(k=>signals.add(k));};
 keys(anchor).forEach(k=>signals.add(k));
 for(const style of styles)add(style[0]);
 // Preserve an actual offensive priority line as well as a different action
 // by its partner. The latter may attack, switch, set up, heal, or defend.
 for(let j=0;j<2;j++){
  const fast=order.find(c=>describe(c)[j].fast);add(fast);
  if(fast){const first=describe(fast);add(order.find(c=>{
   const d=describe(c);return d[j].fast&&d[j].action===first[j].action&&d[j].loc===first[j].loc&&d[1-j].action!==first[1-j].action;}));}
 }
 add(styles[2].find(c=>describe(c).some(x=>x.type==='switch')));
 // Deterministic coverage of unseen moves AND target assignments, not just
 // the top ranks from three near-identical style lists.
 while(rows.length<8){
  let top=null,score=-1;for(const c of order){if(rows.includes(c))continue;
   const n=keys(c).reduce((v,k)=>v+(signals.has(k)?0:k.includes(':act:')?3:1),0);
   if(n>score){score=n;top=c;}
  }if(!top)break;add(top);
 }
 return rows;
}
const runPolicy=(...args)=>runWithNominees(broader,...args);
module.exports={runPolicy,broader};
