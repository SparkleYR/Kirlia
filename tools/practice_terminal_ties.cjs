'use strict';
// Diagnostic only: show when an apparent endgame "recommendation" is an
// arbitrary tie on all sampled terminal outcomes. Fixed synthetic cases only.
const {fixtures,position}=require('./practice_plan_trial_endgame.cjs');
const {choose}=require('./bench_endgame.cjs');
const {owner}=require('./strategy_eval.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
function occupied(cmd,b,focus){
 return cmd.split(',').every(token=>{
  const t=/^move \d+ (-?\d+)(?: |$)/.exec(token.trim());
  if(!t||!+t[1])return true;
  const n=+t[1],m=b.sides[n<0?focus:1-focus].active[Math.abs(n)-1];
  return !!m&&!m.fainted&&m.hp>0;
 });
}
function describe(table,b,focus){
 const rows=table.filter(r=>occupied(r.cmd,b,focus));
 if(!rows.length)return {status:'no occupied-target comparison',recommendation:null};
 const utility=r=>r.win-r.loss-r.censored;
 const sorted=[...rows].sort((a,c)=>utility(c)-utility(a)||a.censored-c.censored);
 const top=sorted.filter(r=>utility(r)===utility(sorted[0])&&r.censored===sorted[0].censored);
 return {status:top.length>1?'no unique sampled best':'unique sampled best',recommendation:top.length===1?top[0].cmd:null,
  tied_commands:top.map(r=>r.cmd),excluded_empty_targets:table.length-rows.length,
  limits:'Only sampled terminal replies and fixed followup; a tie is not a proof of equal optimal play.'};
}
function main(){
 const ix=fixtures.findIndex(r=>r[0]===process.argv[2]);
 if(ix<0)throw Error('Choose a fixed synthetic case: '+fixtures.map(f=>f[0]).join(', '));
 const {scenario,ledger}=position(fixtures[ix]),b=createPosition(owner,scenario,ledger);
 try{const r=choose(b,0);console.log(JSON.stringify(describe(r.table,b,0)));}
 finally{b.destroy();}
}
module.exports={occupied,describe};if(require.main===module)main();
