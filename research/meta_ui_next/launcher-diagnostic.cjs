'use strict';
// Verification-only local process aggregate. Never emit raw reason strings,
// private request/pending choice details, filesystem paths or latent effects.
function category(reason){
 if(reason==='deadline'||reason==='watchdog')return 'deadline-or-watchdog';
 if(reason==='shared own-request retry budget exhausted')return 'shared-budget-exhausted';
 if(reason==='preparation deadline')return 'public-preparation-deadline';
 if(/^Public binding uncertainty:/.test(reason))return 'ambiguous-public-binding';
 if(/^Public effects (?:reconstruction withheld|unsupported)/.test(reason)||reason==='unsupported Fire Boost public reconstruction')return 'unsupported-public-effect';
 if(/^unsupported public reconstruction:/.test(reason))return 'unsupported-public-reconstruction';
 if(/^public preparation failure:/.test(reason))return 'public-preparation-failure';
 if(reason==='worker-result'||reason==='no mapped legal ranked action')return 'empty-or-unmapped-public-slate';
 if(reason==='previous worker retirement')return 'worker-retirement';
 if(/^(?:worker-(?:failure|exit)|worker dispatch failure)/.test(reason))return 'worker-error';
 if(/^(?:Witnessed native|Witnessed type|Witnessed singleton)/.test(reason))return 'mechanics-hydration-gate';
 if(['closed','superseded'].includes(reason))return 'superseded';
 return 'other-controller-failure';
}
function aggregate(stats){
 const {decisions,computed,fallbacks,reasons}=stats??{};
 if(![decisions,computed,fallbacks].every(x=>Number.isSafeInteger(x)&&x>=0)||computed+fallbacks!==decisions||!reasons||typeof reasons!=='object')throw Error('Invalid aggregate actor counts');
 const reasonCounts={};
 for(const [reason,n] of Object.entries(reasons)){
  if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid fallback count');
  if(n){const k=category(reason);reasonCounts[k]=(reasonCounts[k]||0)+n;}
 }
 if(Object.values(reasonCounts).reduce((a,b)=>a+b,0)!==fallbacks)throw Error('Unaccounted controller fallback');
 return {decisions,computed,fallbacks,reasonCounts};
}
module.exports={aggregate,category};
