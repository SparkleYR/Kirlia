'use strict';
// Conditional stress ranker. Unknown true-build probability deliberately not
// manufactured; no selection from an uncalibrated or incompletely covered grid.
const {interval,POLICY}=require('./ranker.cjs'),sum=x=>x.reduce((a,b)=>a+b,0),mean=x=>sum(x)/x.length,canon=x=>[...x].sort().join('|');
function choose(xs,n){return n===0?[[]]:n<0||n>xs.length?[]:xs.flatMap((v,i)=>choose(xs.slice(i+1),n-1).map(a=>[v,...a]));}
function key(r){return [r.identity,r.lead,r.world,r.policy].join('~');}
function evaluate({model,calibration,anchor,candidates,previewFamilies,design,rows,unknown}={}){
 if(!Array.isArray(candidates)||!candidates.length||!candidates.includes(anchor)||new Set(candidates).size!==candidates.length||!candidates.every(x=>/^[1-6]{4}$/.test(x)&&new Set(x).size===4))throw Error('raw preview candidates required');
 if(!Array.isArray(previewFamilies)||previewFamilies.length!==6||new Set(previewFamilies).size!==6||previewFamilies.some(x=>typeof x!=='string'||!/^[a-z0-9]+$/.test(x)))throw Error('verified six distinct preview families required');
 if(!unknown||unknown.kind!=='unquantified-hidden-build-tail')throw Error('unquantified hidden build support must be explicit; no invented probability');
 const all=choose(previewFamilies,4).map(canon),by=new Map(),needed=new Map();for(const r of design){
  if(!all.includes(r.identity)||!POLICY.includes(r.policy)||typeof r.world!=='string'||!r.world||r.world.includes('~')||typeof r.lead!=='string'||new Set(r.lead.split('|')).size!==2||r.lead.split('|').some(f=>!r.identity.split('|').includes(f)))throw Error('unverified conditional context design');
  const k=key(r);if(needed.has(k))throw Error('duplicate conditional context');needed.set(k,r);const q=r.identity+'~'+r.policy,a=by.get(q)||[];a.push(r);by.set(q,a);}
 const missingDesign=[];for(const identity of all)for(const policy of POLICY){const x=by.get(identity+'~'+policy)||[];if(new Set(x.map(y=>y.world)).size<2||new Set(x.map(y=>y.lead)).size<2)missingDesign.push({identity,policy,reason:'requires two represented distinct world and raw lead families'});}
 const obs=new Map();for(const r of rows){const k=key(r),p=r.candidate+'~'+k;if(!needed.has(k)||r.candidate===anchor||!candidates.includes(r.candidate)||obs.has(p)||!Array.isArray(r.x))throw Error('unexpected duplicate or unsupported prediction row');obs.set(p,r);}
 function score(candidate){
  const perPolicy=[],unrepresented=[];for(const policy of POLICY){
   const idRows=[];for(const identity of all){
    const matched=by.get(identity+'~'+policy)||[],records=matched.map(d=>{const r=obs.get(candidate+'~'+key(d));if(!r){unrepresented.push(key(d));return {qualified:false,delta:[-1,1],harmUpper:1,benefitLower:0};}return interval(model,calibration,r.x,r.featureHash);});
    if(!records.length){idRows.push({identity,lo:-1,hi:1,harm:1,benefit:0,qualified:false});continue;}
    // Equal weight over represented worlds THEN raw lead family. A world
    // with many generated subcases cannot dominate an identity.
    const ws=[...new Set(matched.map(r=>r.world))],worlds=ws.map(w=>{const leads=[...new Set(matched.filter(r=>r.world===w).map(r=>r.lead))];return leads.map(l=>records.filter((_,i)=>matched[i].world===w&&matched[i].lead===l));});
    const get=fn=>mean(worlds.map(ls=>mean(ls.map(z=>mean(z.map(fn))))));
    idRows.push({identity,lo:get(x=>x.delta[0]),hi:get(x=>x.delta[1]),harm:get(x=>x.harmUpper),benefit:get(x=>x.benefitLower),qualified:records.every(r=>r.qualified)});
   }
   perPolicy.push({policy,lower:mean(idRows.map(r=>r.lo)),upper:mean(idRows.map(r=>r.hi)),worstIdentityLower:Math.min(...idRows.map(r=>r.lo)),harmUpper:mean(idRows.map(r=>r.harm)),benefitLower:mean(idRows.map(r=>r.benefit)),identities:idRows});
  }
  const qualifies=calibration.ready&&calibration.alpha===.1&&calibration.clusters>=9&&!missingDesign.length&&!unrepresented.length&&perPolicy.every(p=>p.identities.every(r=>r.qualified)&&p.lower>0&&p.worstIdentityLower>=-.25&&p.harmUpper<=.35&&p.benefitLower>p.harmUpper);
  return {candidate,qualifies,perPolicy,unrepresented,stressMacroLower:mean(perPolicy.map(p=>p.lower)),wholeBeliefDelta:[-1,1]};
 }
 const ranked=candidates.filter(c=>c!==anchor).map(score).sort((a,b)=>b.stressMacroLower-a.stressMacroLower||candidates.indexOf(a.candidate)-candidates.indexOf(b.candidate)),best=ranked.find(r=>r.qualifies);
 return {anchor,experimentalCandidate:best?.candidate??null,stockForUnqualifiedDeployment:anchor,wholeBeliefCertification:false,unknown:{...unknown,interval:[-1,1]},mechanicalIdentityCount:all.length,missingDesign,ranked,meaning:'conditional paired empirical stress model only, no human bring probability or universal certificate'};
}
module.exports={evaluate,key};
