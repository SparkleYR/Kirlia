'use strict';
// Independent diagnostic only; cannot select/modify the already sealed arms.
const {fixtures}=require('./endgame_guidance_fixtures.cjs');
const {make,portfolio,rollout}=require('./endgame_guidance.cjs');
const fs=require('node:fs'),crypto=require('node:crypto');
const cfg={seeds:[55001,55021],seats:[1,2],depth:18,rows:8,replies:3};
function probe(b,focus){
 const rows=portfolio(b,focus,cfg.rows,true),cols=portfolio(b,1-focus,cfg.replies,true);
 let samples=0,nodes=0,unknown=0,separated=false;
 outer:for(const n of cfg.seeds)for(const reply of cols){
  const known=new Set();
  for(const c of rows){
   const r=rollout(b,focus,c,reply,n,cfg.depth,'heuristic');samples++;nodes+=r.steps;
   if(r.outcome===null)unknown++;else known.add(r.outcome);
  }
  if(known.size>1){separated=true;break outer;}
 }
 return {samples,nodes,unknown,separated,own_candidates:rows.length,foe_candidates:cols.length,
         classification:separated?'sampled separation':unknown?'inconclusive censoring':'no sampled separation'};
}
function main(){
 console.log(JSON.stringify({contract:cfg,source_sha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')}));
 for(const f of fixtures)for(const seat of cfg.seats){
  const b=make(f,seat);try{console.log(JSON.stringify({case:f.id,seat,...probe(b,seat-1)}))}finally{b.destroy()}
 }
}
module.exports={cfg,probe};if(require.main===module)main();
