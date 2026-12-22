'use strict';
// Outcome-only sensitivity: fixed completed warm preview orders. No preview
// selector, adapter, hidden-sheet input endpoint or new position accepted.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {simulate}=require('./preview_plan_trial.cjs');
const {owner}=require('./strategy_eval.cjs');
const ROOT=path.resolve(__dirname,'..');
const panel=path.join(ROOT,'out/tournament-panel2.json');
const sha='f2f6d48915a26e3f803c27f93c019c93993e63bd4fdac399412befe7ec55854b';
const frozen={arena7b:['1345','1345'],fight114b:['1245','1625'],arena8b:['2514','1623']};
const orders=['1234','3456','5612'],seeds=[64711,64723];
function run(){
 const bytes=fs.readFileSync(panel),digest=crypto.createHash('sha256').update(bytes).digest('hex');
 if(digest!==sha)throw Error('Changed evaluation panel');
 const rows=JSON.parse(bytes).rosters;
 if(rows.length!==3||!rows.every(r=>Object.hasOwn(frozen,r.id))||new Set(rows.map(r=>r.id)).size!==3)throw Error('Wrong cohort');
 const own=owner.team(require('../src/python/kirlia/resources/md-practice.json').paste);
 if(!own.valid)throw Error('Invalid bundled practice team');
 const out=[];
 for(const r of rows){
  for(const order of orders)for(const seed of seeds)for(const swap of [false,true]){
   const pair={id:r.id,order,seed,seat:swap?2:1};
   for(const [index,arm] of ['baseline','coherent'].entries()){
    const t=performance.now();
    const result=simulate(own.team,r.team,frozen[r.id][index],order,seed,swap);
    if(![0,.5,1].includes(result.score))throw Error('Incomplete continuation, no paired score estimate');
    out.push({...pair,arm,pick:frozen[r.id][index],score:result.score,turns:result.turns,elapsed_ms:performance.now()-t});
   }
  }
 }
 if(out.length!==72)throw Error('Incomplete schedule');
 return {protocol:'tournament-preview-outcome-sensitivity-v1',panel_sha256:sha,frozen_orders:frozen,opposing_orders:orders,seeds,rows:out};
}
if(require.main===module)console.log(JSON.stringify(run(),null,2));
module.exports={run,frozen,orders,seeds};
