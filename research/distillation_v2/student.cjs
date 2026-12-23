'use strict';
// An optional offline research ranker. This API receives no Battle or foe
// side, cannot alter a model or submit an action, and always has an anchor.
const {N,encodeContext}=require('./encoder.cjs');
const schema='kirlia-public-distill-1';
function validate(m){
 if(m?.schema!==schema||m.view!=='public-prefix-own-menu-only'||m.release!==false||!Array.isArray(m.names)||m.names.join('|')!==N.join('|')||!Array.isArray(m.weights)||m.weights.length!==N.length||!m.weights.every(Number.isFinite)||![.5,1,1.5,2].includes(m.margin))throw Error('Incompatible public-only student model');
 return m;
}
function rank(model,dex,ctx,legal,anchor,deadline=Infinity,now=()=>performance.now()){
 validate(model);
 if(!legal.includes(anchor))throw Error('Missing authoritative legal anchor');
 if(now()>=deadline)return {choice:anchor,reason:'deadline-before-encode',revised:false,tardy:true};
 const started=now();let encoded;
 try{encoded=encodeContext(dex,ctx,legal,anchor);}
 catch(e){if(!/^Unsupported public|^Ambiguous public|^No verified target|^Ambiguous semantic native alias|^Unusable public move/.test(e.message))throw e;return {choice:anchor,reason:e.message,revised:false,unsupported:true,ms:now()-started};}
 const scores=encoded.x.map(x=>x.reduce((a,v,i)=>a+v*model.weights[i],0)),ai=encoded.commands.indexOf(anchor);
 if(!scores.every(Number.isFinite)||ai<0)throw Error('Invalid scored public candidate slate');
 let j=ai;for(let k=0;k<scores.length;k++)if(scores[k]>scores[j]+1e-12)j=k;
 const gain=scores[j]-scores[ai],late=now()>=deadline,change=j!==ai&&gain>=model.margin&&!late;
 return {choice:change?encoded.commands[j]:anchor,revised:change,gain,legal_count:legal.length,reason:late?'deadline-after-encode':change?'learned public override':'retain actor margin',tardy:late,ms:now()-started};
}
module.exports={validate,rank};
