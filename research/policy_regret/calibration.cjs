'use strict';
// Calibration is a separate evaluator-only report. It receives actual
// paired outcomes only AFTER independent public confidence choices locked.
// It cannot derive which challenger to select from actual branch winners.
const avg=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:0;
const valid=v=>v===0||v===.5||v===1;
function rng(seed){let x=seed>>>0;return ()=>{x=(x*1664525+1013904223)>>>0;return x/4294967296;};}
function assess({records,policies=['actor','independent'],expectedContexts}){
 const minGroups=8,minSelected=12,replicates=10000,seed=71431;
 if(!Array.isArray(records)||!Number.isInteger(expectedContexts)||expectedContexts<1||new Set(policies).size!==policies.length)throw Error('invalid prospectively locked calibration manifest');
 if(records.length!==expectedContexts)return {licensed:false,reason:'incomplete registered contexts',written:records.length,expectedContexts};
 const unique=new Set(),groups=new Map(),bad=[];
 for(const r of records){
  const key=r?.key;
  if(!key||unique.has(key)||!r.group||!policies.includes(r.policy)||typeof r.changed!=='boolean'){
   bad.push(key||'unidentified');continue;
  }
  unique.add(key);
  if(r.status!=='complete'||!Array.isArray(r.anchor)||!Array.isArray(r.chosen)||r.anchor.length<2||r.anchor.length!==r.chosen.length||
   r.anchor.some(u=>!valid(u))||r.chosen.some(u=>!valid(u))||(!r.changed&&r.anchor.some((u,i)=>u!==r.chosen[i]))){
   bad.push(key);continue;
  }
  const value=avg(r.chosen.map((v,i)=>v-r.anchor[i]));
  const g=groups.get(r.group)||{rows:[],byPolicy:new Map()};g.rows.push({value,changed:r.changed});
  const p=g.byPolicy.get(r.policy)||[];p.push(value);g.byPolicy.set(r.policy,p);groups.set(r.group,g);
 }
 if(bad.length)return {licensed:false,reason:'invalid/missing matched actual labels',bad};
 const groupRows=[...groups].map(([id,g])=>({id,selected:g.rows.filter(x=>x.changed).length,contexts:g.rows.length,
  mean:avg(g.rows.map(x=>x.value)),refs:Object.fromEntries(policies.map(p=>[p,g.byPolicy.has(p)?avg(g.byPolicy.get(p)):null]))}));
 if(groupRows.some(g=>Object.values(g.refs).some(v=>v===null)))return {licensed:false,reason:'one or more roster groups missing a required opposing policy',groupRows};
 const selected=groupRows.reduce((n,g)=>n+g.selected,0),byPolicy=Object.fromEntries(policies.map(p=>[p,avg(groupRows.map(g=>g.refs[p]))]));
 const means=groupRows.map(g=>g.mean),positive=means.filter(v=>v>0),share=positive.length?Math.max(...positive)/positive.reduce((a,b)=>a+b,0):1;
 const f=rng(seed),boot=Array.from({length:replicates},()=>avg(means.map(()=>means[Math.floor(f()*means.length)]))).sort((a,b)=>a-b);
 const lower=boot[Math.ceil(.1*boot.length)-1],checks={groupCount:groupRows.length>=minGroups,interventions:selected>=minSelected,
  bothPolicies:policies.every(p=>byPolicy[p]>0),oneSidedRosterLower:lower>0,concentration:share<=.5};
 return {licensed:Object.values(checks).every(Boolean),checks,groupRows,selected,byPolicy,macroMean:avg(means),bootstrapOneSided90Lower:lower,
  largestShareOfPositiveRosterGain:share,reason:Object.values(checks).every(Boolean)?'development confidence license; independent assessment still required':'prespecified conditional-regret confidence gate failed'};
}
module.exports={assess};
