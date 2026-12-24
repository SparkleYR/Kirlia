'use strict';
// Pure matched native-outcome scheduling and interpretation. No unpaired
// score, actual hidden set, future game outcome, or arbitrary heuristic
// terminal value can enter these complete-cell features.
const avg=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
const valid=u=>u===null||u===0||u===.5||u===1;
const tag=(i,w,p,s)=>JSON.stringify([i,w,p,s]);
function design({identitySupport,representation,policies,seeds,candidates}){
 if(!identitySupport?.verified||!Array.isArray(policies)||policies.length<2||new Set(policies).size!==policies.length||
 !Array.isArray(seeds)||!seeds.length||new Set(seeds).size!==seeds.length||!Array.isArray(candidates)||candidates.length<2||new Set(candidates).size!==candidates.length)throw Error('invalid matched regret design');
 const reps=new Map(representation.map(r=>[r.key,r])),groups=[],cells=[];
 for(const i of identitySupport.identities)for(const p of policies){
  const rep=reps.get(i.key),worlds=(rep?.worlds||[]).map(w=>({...w}));
  if(new Set(worlds.map(w=>w.id)).size!==worlds.length)throw Error('duplicate conditional world');
  groups.push({identity:i.key,policy:p,represented:worlds.length,memberUnknown:rep?.memberUnknown??null,conditionalSetCoverage:'source-stress-samples-only',unsupportedReason:worlds.length?null:rep?.reason||'identity not source represented'});
  // Breadth = earliest world/seed across ALL legal identity-policy groups.
  // Later rounds require the same joint slate before a cell is accepted.
  for(const [wi,w] of worlds.entries())for(const [si,s] of seeds.entries()){
   cells.push({key:tag(i.key,w.id,p,s),identity:i.key,world:w.id,policy:p,seed:s,worldIndex:wi,seedIndex:si,
    priorWeight:Number.isFinite(w.priorWeight)&&w.priorWeight>=0?w.priorWeight:null,breadth:wi===0&&si===0});
  }
 }
 return {groups,cells,candidates:[...candidates],policies:[...policies],seeds:[...seeds],anchor:candidates[0],identityTotal:identitySupport.total};
}
function accept(d,complete=[],batch){
 const def=d.cells.find(c=>c.key===batch?.key);
 if(!def||complete.some(x=>x.key===def.key)||!batch.complete||!Array.isArray(batch.outcomes)||batch.outcomes.length!==d.candidates.length||
  batch.outcomes.some(u=>!valid(u))||batch.candidates?.length!==d.candidates.length||batch.candidates.some((x,i)=>x!==d.candidates[i])||
  batch.actualSeed!==undefined||batch.trueOpponent!==undefined)throw Error('unpaired/incomplete or private matched batch');
 return [...complete,{...def,outcomes:[...batch.outcomes]}];
}
function delta(alt,a){
 return {lo:(alt??0)-(a??1),hi:(alt??1)-(a??0),mid:(alt??.5)-(a??.5),
  resolved:alt!==null&&a!==null,benefit:alt!==null&&a!==null&&alt>a,harm:alt!==null&&a!==null&&alt<a};
}
function groupRows(d,complete,j){
 return d.groups.map(g=>{
  const xs=complete.filter(x=>x.identity===g.identity&&x.policy===g.policy);
  if(!xs.length)return {...g,n:0,lo:-1,hi:1,mid:0,priorMid:null,resolved:0,benefits:0,harms:0};
  const r=xs.map(c=>({...delta(c.outcomes[j],c.outcomes[0]),world:c.world,prior:c.priorWeight}));
  // Repeated seeds are averaged within each conditional world first.
  // Adaptive sampling more often from an identity/world cannot inflate its
  // weight in another group.
  const worlds=[...new Set(r.map(x=>x.world))].map(w=>{
   const zs=r.filter(x=>x.world===w);return {lo:avg(zs.map(x=>x.lo)),hi:avg(zs.map(x=>x.hi)),mid:avg(zs.map(x=>x.mid)),prior:zs[0].prior};
  });
  const integral=worlds.every(w=>Number.isFinite(w.prior))?worlds.reduce((a,w)=>a+w.prior,0):0;
  return {...g,n:r.length,worlds:worlds.length,seedCount:new Set(xs.map(x=>x.seed)).size,lo:avg(worlds.map(w=>w.lo)),hi:avg(worlds.map(w=>w.hi)),mid:avg(worlds.map(w=>w.mid)),
   priorMid:integral>0?worlds.reduce((a,w)=>a+w.prior*w.mid,0)/integral:null,
   resolved:r.filter(x=>x.resolved).length,benefits:r.filter(x=>x.benefit).length,harms:r.filter(x=>x.harm).length,benefitRate:r.filter(x=>x.benefit).length/r.length,harmRate:r.filter(x=>x.harm).length/r.length};
 });
}
function next(d,complete=[]){
 const done=new Set(complete.map(x=>x.key)),remaining=d.cells.filter(x=>!done.has(x.key));if(!remaining.length)return null;
 const breadth=remaining.filter(x=>x.breadth);
 if(breadth.length)return breadth[0];
 // Fair coverage first, then the group with the largest unresolved interval
 // or contender disagreement among *simulated* results. No actual label
 // or true private set consulted. Each selected cell is still complete slate.
 const records=d.candidates.slice(1).map((_,j)=>groupRows(d,complete,j+1));
 const priority=c=>{
  const g=records.map(rows=>rows.find(r=>r.identity===c.identity&&r.policy===c.policy));
  return {n:g[0].n,u:Math.max(...g.map(z=>z.hi-z.lo))+Math.max(...g.map(z=>z.mid))-Math.min(...g.map(z=>z.mid))};
 };
 return remaining.sort((a,b)=>{
  const x=priority(a),y=priority(b);return x.n-y.n||y.u-x.u||a.worldIndex-b.worldIndex||a.seedIndex-b.seedIndex||a.key.localeCompare(b.key);
 })[0];
}
function summarize(d,complete){
 const anchor={candidate:d.anchor,mean:0,minimax:0,conditionalPrior:0,meanLower:0,meanUpper:0,policy:[],groups:[],available:true};
 const alternatives=d.candidates.slice(1).map((candidate,j)=>{
  const g=groupRows(d,complete,j+1);
  const policy=d.policies.map(policy=>{
   const xs=g.filter(x=>x.policy===policy),n=xs.reduce((s,x)=>s+x.n,0);
   const resolved=xs.reduce((s,x)=>s+x.resolved,0),benefits=xs.reduce((s,x)=>s+x.benefits,0),harms=xs.reduce((s,x)=>s+x.harms,0);
   return {policy,mean:avg(xs.map(x=>x.mid)),lower:avg(xs.map(x=>x.lo)),upper:avg(xs.map(x=>x.hi)),resolved,n,benefits,harms,macroBenefitRate:avg(xs.map(x=>x.benefitRate??0)),macroHarmRate:avg(xs.map(x=>x.harmRate??0)),allIdentityGroups:xs.every(x=>x.n>0)};
  });
  const priorOK=g.every(x=>x.priorMid!==null);
  // Identity weighting is equal stress weighting, not a guessed true bring
  // distribution. Prior weights only rank conditional represented sets within
  // one identity. Unsupported identities remain interval [-1,+1] elsewhere.
  return {candidate,mean:avg(g.map(x=>x.mid)),minimax:Math.min(...g.map(x=>x.lo)),
   conditionalPrior:priorOK?avg(g.map(x=>x.priorMid)):null,meanLower:avg(g.map(x=>x.lo)),meanUpper:avg(g.map(x=>x.hi)),
   policy,groups:g,available:g.every(x=>x.n>0),worstGroupLower:Math.min(...g.map(x=>x.lo))};
 });
 const rank=(key)=>[anchor,...alternatives].filter(x=>Number.isFinite(x[key])).sort((a,b)=>b[key]-a[key]||d.candidates.indexOf(a.candidate)-d.candidates.indexOf(b.candidate))[0].candidate;
 const choices={mean:rank('mean'),minimax:rank('minimax'),conditionalPrior:rank('conditionalPrior')};
 const x=alternatives.find(z=>z.candidate===choices.mean);
 // Predeclared non-deployable confidence classifier. It may be *evaluated*
 // prospectively, not treated as proven policy. No blanket worst-case veto
 // from a single mild downside, but no absent identity, cross-policy conflict
 // or low terminal-resolution support masquerades as positive confidence.
 let classification='no-positive-regret',confidence=d.anchor;
 if(x){
  const supported=x.available&&x.conditionalPrior!==null&&x.groups.every(g=>Array.isArray(g.memberUnknown)&&g.memberUnknown.length>0&&g.memberUnknown.every(m=>Number.isFinite(m.unknown)&&m.unknown<.90));
  if(!supported)classification='unsupported-identity-or-conditional-prior';
  else if(choices.mean!==choices.conditionalPrior)classification='ranking-disagreement';
  else if(x.policy.some(p=>p.mean<.1||p.macroBenefitRate<=p.macroHarmRate))classification='policy-specific-tradeoff';
  else if(x.groups.some(g=>(g.seedCount||0)<2)||x.policy.some(p=>!p.n||p.resolved/p.n<.75)||x.meanLower<0||x.worstGroupLower<-.5)classification='low-terminal-or-downside-confidence';
  else {classification='robust-positive-regret';confidence=x.candidate;}
 }
 return {choices,confidence,classification,alternatives,completed:complete.length,
  breadthComplete:d.groups.every(g=>complete.some(x=>x.identity===g.identity&&x.policy===g.policy)),
  unrepresented:d.groups.filter(g=>!complete.some(x=>x.identity===g.identity&&x.policy===g.policy))};
}
module.exports={design,accept,delta,next,summarize};
