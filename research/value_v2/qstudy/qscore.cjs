'use strict';
// Research-only readout over a synthetic replayed board's candidate/reply feature grid.
// No external command source, screen, captured battle or online interface.
const {cfg,names}=require('./generate.cjs');
function predict(model,x){
 if(model?.schema!==cfg.schema||model.view!=='privileged-synthetic-joint-action'||!Array.isArray(model.weights)||model.weights.length!==names.length||!Array.isArray(model.names)||model.names.join('|')!==names.join('|')||!Array.isArray(x)||x.length!==names.length||!x.every(Number.isFinite)||!model.weights.every(Number.isFinite)||!Number.isFinite(model.bias))throw Error('Invalid research evaluator schema');
 const z=x.reduce((s,v,i)=>s+v*model.weights[i],model.bias);
 return 1/(1+Math.exp(-Math.max(-40,Math.min(40,z))));
}
function rank(model,grid){
 if(!grid.length||!grid[0].length||grid.some(g=>g.length!==grid[0].length))throw Error('Empty/incomplete joint slate');
 const probs=grid.map(row=>row.map(c=>predict(model,c.x))),scores=probs.map(ps=>.65*ps.reduce((a,b)=>a+b,0)/ps.length+.35*Math.min(...ps));
 return {index:scores.indexOf(Math.max(...scores)),scores,probs};
}
module.exports={predict,rank};
