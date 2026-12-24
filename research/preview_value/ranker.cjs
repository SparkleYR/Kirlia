'use strict';
// Offline paired conditional-regret regression and group-held uncertainty.
// No native Battle, model provider, source fetch, actual labels generated,
// or current policy hook. Fitting requires complete detached-teacher rows.
const sum=x=>x.reduce((a,b)=>a+b,0),id=x=>String(x??''),dot=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s;},clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const POLICY=['actor','independent'],PART=['fit','cal','assessment'];
function validate(rows){
 if(!Array.isArray(rows)||!rows.length)throw Error('nonempty paired teacher labels required');const first=rows[0],dim=first.x?.length,featureHash=first.featureHash;
 if(!dim||typeof featureHash!=='string'||!featureHash)throw Error('feature version required');
 const domains=new Map(),clusters=new Map(),seen=new Set();
 for(const r of rows){
  if(!PART.includes(r.partition)||typeof r.cluster!=='string'||!r.cluster||!POLICY.includes(r.policy)||r.featureHash!==featureHash||!Array.isArray(r.x)||r.x.length!==dim||!r.x.every(Number.isFinite))throw Error('mixed or invalid teacher feature rows');
  if(!Array.isArray(r.rosterKeys)||r.rosterKeys.length!==2||r.rosterKeys.some(x=>typeof x!=='string'||!x)||r.rosterKeys[0]===r.rosterKeys[1]||!Array.isArray(r.eventKeys)||!Array.isArray(r.accountKeys))throw Error('missing both participant grouping identifiers');
  if(r.scope!=='synthetic'&&r.scope!=='event')throw Error('explicit evidence population');if(r.scope==='event'&&(!r.eventKeys.length||!r.accountKeys.length))throw Error('event rows lack event/account grouping');
  for(const k of ['identity','lead','world','candidate','anchor','contextId'])if(typeof r[k]!=='string'||!r[k])throw Error('missing conditional row key '+k);
  if(r.candidate===r.anchor)throw Error('teacher row must be paired alternative vs stock');
  if(seen.has(r.contextId+'|'+r.candidate+'|'+r.policy))throw Error('duplicate paired context');seen.add(r.contextId+'|'+r.candidate+'|'+r.policy);
  const clusterKey=r.partition+'|'+r.cluster;if(clusters.has(r.cluster)&&clusters.get(r.cluster)!==r.partition)throw Error('cluster split overlap');clusters.set(r.cluster,r.partition);
  // A connected roster/event/account pairing component belongs to one
  // cluster. Never claim shared opponents are independent samples.
  for(const [kind,keys] of [['roster',r.rosterKeys],['event',r.eventKeys],['account',r.accountKeys]])for(const x of keys){if(typeof x!=='string'||!x)throw Error('invalid group key');const k=kind+'|'+x;if(domains.has(k)&&domains.get(k)!==clusterKey)throw Error('shared participant/source across cluster or split');domains.set(k,clusterKey);}
  if(!Array.isArray(r.pairs)||r.pairs.length<4)throw Error('incomplete matched terminal label');
  const seed=new Set(),seat=new Set(),paired=new Set();
  for(const p of r.pairs){if(!p.complete||!Number.isInteger(p.seed)||![0,1].includes(p.seat)||![0,.5,1].includes(p.anchor)||![0,.5,1].includes(p.alternative))throw Error('censored/partial/nonterminal pair');const k=p.seed+'|'+p.seat;if(paired.has(k))throw Error('duplicate seed/seat pair');paired.add(k);seed.add(p.seed);seat.add(p.seat);}
  if(seed.size<2||seat.size!==2)throw Error('requires independent seeds and both physical seats');
 }
 return {dim,featureHash,clusters:clusters.size,rows:rows.length};
}
function label(r){const d=r.pairs.map(p=>p.alternative-p.anchor);return {delta:sum(d)/d.length,harm:d.filter(x=>x<0).length/d.length,benefit:d.filter(x=>x>0).length/d.length};}
// Equal stress importance across independent group, provider, identity,
// lead, candidate and world. This is a training DESIGN weight only; it is
// never presented as observed human bring frequency.
function weights(rows){
 const levels=['cluster','policy','identity','lead','candidate','world'],w=new Float64Array(rows.length);
 function go(indices,lev,mass){if(lev===levels.length){for(const i of indices)w[i]=mass/indices.length;return;}const sub=new Map();for(const i of indices){const k=rows[i][levels[lev]],a=sub.get(k)||[];a.push(i);sub.set(k,a);}for(const a of sub.values())go(a,lev+1,mass/sub.size);}
 go(rows.map((_,i)=>i),0,1);return [...w];
}
// Weighted RMS scaling (no centering: zero candidate delta stays zero).
// Solve regularized normal equations with implicit matrix-vector products;
// O(rows*features) per iteration and no huge dense d×d storage.
function fit(rows,{lambda=.1,maxIter=100,tol=1e-8}={}){
 const v=validate(rows);if(rows.some(r=>r.partition!=='fit'))throw Error('held/cal labels cannot enter fit');
 for(const k of new Set(rows.map(r=>r.cluster)))if(new Set(rows.filter(r=>r.cluster===k).map(r=>r.policy)).size!==POLICY.length)throw Error('fit clusters lack both provider strata');
 if(!Number.isFinite(lambda)||lambda<=0||!Number.isInteger(maxIter)||maxIter<1)throw Error('invalid frozen regularizer');
 const n=rows.length,d=v.dim,w=weights(rows),scale=new Float64Array(d),target=rows.map(label);
 for(let i=0;i<n;i++)for(let j=0;j<d;j++)scale[j]+=w[i]*rows[i].x[j]**2;for(let j=0;j<d;j++)scale[j]=Math.sqrt(scale[j])>1e-8?Math.sqrt(scale[j]):1;
 const X=rows.map(r=>Float64Array.from(r.x,(x,j)=>x/scale[j]));
 function mult(b){const out=Float64Array.from(b,x=>lambda*x);for(let i=0;i<n;i++){const t=w[i]*dot(X[i],b);for(let j=0;j<d;j++)out[j]+=X[i][j]*t;}return out;}
 function solve(prop){
  const rhs=new Float64Array(d);for(let i=0;i<n;i++){const y=w[i]*target[i][prop];for(let j=0;j<d;j++)rhs[j]+=X[i][j]*y;}
  const b=new Float64Array(d),r=rhs.slice(),p=r.slice(),den=Math.max(1e-20,dot(rhs,rhs));let norm=dot(r,r),iters=0;
  for(;iters<maxIter&&norm/den>tol**2;iters++){const z=mult(p),q=dot(p,z);if(!(q>0))throw Error('ridge implicit solve failed');const a=norm/q;for(let j=0;j<d;j++){b[j]+=a*p[j];r[j]-=a*z[j];}const n2=dot(r,r),beta=n2/norm;for(let j=0;j<d;j++)p[j]=r[j]+beta*p[j];norm=n2;}
  return {coef:[...b],iterations:iters,relativeResidual:Math.sqrt(norm/den),converged:norm/den<=tol**2};
 }
 const delta=solve('delta'),harm=solve('harm'),benefit=solve('benefit'),fitClusters=[...new Set(rows.map(r=>r.cluster))].sort(),
 fitGroups={rosterKeys:[...new Set(rows.flatMap(r=>r.rosterKeys))],eventKeys:[...new Set(rows.flatMap(r=>r.eventKeys))],accountKeys:[...new Set(rows.flatMap(r=>r.accountKeys))]};
 return {schema:'conditional-preview-ridge-v1',featureHash:v.featureHash,dimension:d,scale:[...scale],delta,harm,benefit,fitClusters,fitGroups,lambda,rows:n,terminalPairs:sum(rows.map(r=>r.pairs.length)),weightMeaning:'equal conditional stress design weights, not posterior bring odds'};
}
function prediction(model,x,hash){
 if(hash!==model.featureHash||!Array.isArray(x)||x.length!==model.dimension||!x.every(Number.isFinite))throw Error('feature/model mismatch');
 if(![model.delta,model.harm,model.benefit].every(r=>r.converged))throw Error('unconverged value model');
 const z=x.map((v,j)=>v/model.scale[j]);return {delta:clamp(dot(z,model.delta.coef),-1,1),harm:clamp(dot(z,model.harm.coef),0,1),benefit:clamp(dot(z,model.benefit.coef),0,1)};
}
// One residual per independent calibration cluster, jointly maximized over
// every candidate/identity/world/lead and both policy families in that cluster.
// Coverage claim pertains to similarly generated finite-seed paired outcomes.
function calibrate(model,rows,{alpha=.1}={}){
 validate(rows);if(rows.some(r=>r.partition!=='cal'||r.featureHash!==model.featureHash)||!Number.isFinite(alpha)||alpha<=0||alpha>=1)throw Error('strict separate calibration required');
 for(const r of rows){if(model.fitClusters.includes(r.cluster)||['rosterKeys','eventKeys','accountKeys'].some(k=>r[k].some(v=>model.fitGroups[k].includes(v))))throw Error('fit/calibration provenance overlap');}
 const residual=new Map(),byPolicy=new Map();
 for(const r of rows){const a=prediction(model,r.x,r.featureHash),l=label(r),score=Math.max(Math.abs(a.delta-l.delta),l.harm-a.harm,l.benefit-a.benefit,a.benefit-l.benefit,0);
  residual.set(r.cluster,Math.max(score,residual.get(r.cluster)??0));const pol=byPolicy.get(r.cluster)||new Set();pol.add(r.policy);byPolicy.set(r.cluster,pol);}
 if([...byPolicy.values()].some(s=>s.size!==POLICY.length))throw Error('calibration clusters lack both provider strata');
 const n=residual.size,rank=Math.ceil((n+1)*(1-alpha)),ready=rank<=n,q=ready?[...residual.values()].sort((a,b)=>a-b)[rank-1]:null;
 return {schema:'group-simultaneous-preview-calibration-v1',featureHash:model.featureHash,alpha,clusters:n,rank,ready,q,clusterResiduals:Object.fromEntries(residual),calibrationGroups:{rosterKeys:[...new Set(rows.flatMap(r=>r.rosterKeys))],eventKeys:[...new Set(rows.flatMap(r=>r.eventKeys))],accountKeys:[...new Set(rows.flatMap(r=>r.accountKeys))]},meaning:'joint empirical held-group uncertainty on measured finite-seed paired stress labels; not calibrated opponent bring frequencies'};
}
function interval(model,cal,x,hash){
 if(cal.featureHash!==model.featureHash)throw Error('calibration/model mismatch');const p=prediction(model,x,hash);
 if(!cal.ready||cal.q===null)return {point:p,delta:[-1,1],harmUpper:1,benefitLower:0,qualified:false};
 if(!Number.isFinite(cal.q)||cal.q<0||cal.q>2)throw Error('invalid calibration residual bound');
 return {point:p,delta:[clamp(p.delta-cal.q,-1,1),clamp(p.delta+cal.q,-1,1)],harmUpper:clamp(p.harm+cal.q,0,1),benefitLower:clamp(p.benefit-cal.q,0,1),qualified:true};
}
module.exports={validate,label,weights,fit,prediction,calibrate,interval,POLICY};
