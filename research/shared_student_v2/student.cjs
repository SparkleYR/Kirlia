'use strict';
// Experimental public-only *offline* inference. No native side effects.
const {preparation,makePublicContext,names}=require('./features.cjs');
const schema='kirlia-shared-public-student-2';
function validate(m){
 if(m?.schema!==schema||m.release!==false||m.view!=='spectator-prefix-and-own-menu'||typeof m.calibration_gate!=='boolean'||m.names?.join('|')!==names.join('|')||!Array.isArray(m.coefficients)||m.coefficients.length!==48||m.coefficients.some(w=>w.length!==names.length||!w.every(Number.isFinite))||![.025,.05,.075,.10].includes(m.margin)||(!m.calibration_gate&&m.margin!==.05))throw Error('Invalid research student schema/gate');return m;
}
function adjusted(weights,x){
 const z=weights.map(w=>x.reduce((s,v,i)=>s+v*w[i],0)),m=z.reduce((a,b)=>a+b,0)/z.length,se=Math.sqrt(z.reduce((s,v)=>s+(v-m)**2,0)/(z.length-1));return m-.5*se;
}
// Postgame-only interpretation of this linear ensemble, not an explanation of
// a simulator outcome. Mean terms minus the bootstrap spread penalty exactly
// reconstruct the score. No extra hidden information or causal claim.
function explainMean(model,dex,ctx,legal,anchor,chosen){
 validate(model);const enc=preparation(dex,ctx,legal,anchor),k=enc.commands.indexOf(chosen);if(k<0)throw Error('Explanation outside common public slate');
 const terms=enc.x[k].map((v,j)=>({name:names[j],points:v*model.coefficients.reduce((s,w)=>s+w[j],0)/model.coefficients.length})),mean=terms.reduce((s,z)=>s+z.points,0),score=adjusted(model.coefficients,enc.x[k]);
 return {mean,score,uncertainty_penalty:mean-score,terms:terms.filter(x=>Math.abs(x.points)>1e-10).sort((a,b)=>Math.abs(b.points)-Math.abs(a.points)).slice(0,3)};
}
function rank(model,dex,ctx,legal,anchor,deadline=Infinity,opts={}){
 validate(model);if(!Array.isArray(legal)||!legal.includes(anchor))throw Error('Authoritative legal actor anchor required');
 const now=opts.now||(()=>performance.now()),start=now(),keep=(reason,details={})=>({choice:anchor,revised:false,reason,ms:now()-start,...details});
 if(start>=deadline)return keep('deadline-before-encode',{tardy:true});
 if(!model.calibration_gate&&opts.diagnostic!==true)return keep('calibration-rejected');
 let enc;
 try{enc=preparation(dex,ctx,legal,anchor);}catch(e){if(!/^Unsupported public|^Ambiguous public|^No verified target|^Ambiguous semantic native alias|^Unusable public move/.test(e.message))throw e;return keep(e.message,{unsupported:true});}
 const scores=enc.x.map(x=>adjusted(model.coefficients,x));if(!scores.every(Number.isFinite))throw Error('Nonfinite public rank');let j=0;
 for(let k=1;k<scores.length;k++)if(scores[k]>scores[j]+1e-12)j=k;
 const gain=scores[j],late=now()>=deadline,change=!late&&j>0&&gain>=model.margin;
 return {choice:change?enc.commands[j]:anchor,revised:change,gain,slate_count:enc.commands.length,legal_count:legal.length,diagnostic:!model.calibration_gate,reason:late?'deadline-after-encode':change?'supported-slate model override':'retain actor margin',tardy:late,ms:now()-start};
}
module.exports={schema,validate,rank,adjusted,explainMean,makePublicContext};
