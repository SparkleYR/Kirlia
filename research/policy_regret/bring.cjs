'use strict';
// Pure identity-level source support. No actual hidden brought-four or
// future reveal enters this module. A battle identity not represented by the
// historical set source remains legally possible, never silently eliminated.
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function combinations(xs,n){
 if(!Number.isInteger(n)||n<0||n>xs.length)return [];
 if(!n)return [[]];return xs.flatMap((v,i)=>combinations(xs.slice(i+1),n-1).map(w=>[v,...w]));
}
function enumerate({preview,seen,bring=4,familyOf=id,issues=[]}={}){
 if(!Array.isArray(preview)||preview.length!==6||!Array.isArray(seen)||bring!==4||issues.length)return {verified:false,reason:'unverified public preview/history',identities:[]};
 const roster=preview.map(species=>({species:id(species),family:familyOf(species)})),families=roster.map(r=>r.family);
 if(families.some(x=>!x)||new Set(families).size!==6)return {verified:false,reason:'ambiguous registered species families',identities:[]};
 const by=new Map();
 for(const row of seen){
  const species=typeof row==='string'?row:row.species;
  const f=familyOf(species);if(!f||!families.includes(f)||by.has(f))return {verified:false,reason:'ambiguous public seen identity',identities:[]};
  by.set(f,{species:id(species),family:f,active:typeof row==='object'&&!!row.active,fainted:typeof row==='object'&&!!row.fainted});
 }
 if(by.size>bring)return {verified:false,reason:'too many public brought identities',identities:[]};
 const remaining=roster.filter(r=>!by.has(r.family)),k=bring-by.size,observed=[...by.values()];
 const identities=combinations(remaining,k).map(hidden=>{
  const four=[...observed,...hidden],key=four.map(r=>r.family).sort().join('|');
  return {key,hidden:hidden.map(r=>r.species),hiddenFamilies:hidden.map(r=>r.family),observed:observed.map(r=>({...r})),familySet:four.map(r=>r.family).sort()};
 }).sort((a,b)=>a.key.localeCompare(b.key));
 return {verified:true,total:identities.length,seen:observed.length,remainingToBring:k,identities};
}
// Deterministic diversified search over registered source-linked member sets.
// Exhaustive native identity support and source-set assignment are distinct.
// Every candidate supplies stable sourceKey and original held item. Current
// consumed/swapped item is only a later native hydration field.
function assign({members,pools,maximum=2,maxVisited=50000,deadline=Infinity}={}){
 if(!Array.isArray(members)||!Array.isArray(pools)||members.length!==pools.length||!Number.isInteger(maximum)||maximum<1||!Number.isInteger(maxVisited)||maxVisited<1)throw Error('invalid source assignment request');
 if(!members.length||pools.some(a=>!Array.isArray(a)||!a.length))return {status:'missing-source-member',assignments:[],visited:0,complete:false};
 const checked=pools.map(pool=>{
  const keys=new Set();return pool.filter(x=>{
   if(!x?.sourceKey||keys.has(x.sourceKey)||!Number.isFinite(x.weight)||x.weight<0)return false;keys.add(x.sourceKey);return true;
  }).sort((a,b)=>b.weight-a.weight||String(a.sourceKey).localeCompare(String(b.sourceKey)));
 });
 if(checked.some(a=>!a.length))return {status:'missing-source-member',assignments:[],visited:0,complete:false};
 // Group least alternatives first (tight item-constrained member), preserving
 // displayed member order in each returned source assignment.
 const order=members.map((_,i)=>i).sort((a,b)=>checked[a].length-checked[b].length||a-b);
 const best=[],used=new Set(),partial=Array(members.length),signatures=new Set();let visited=0,exhausted=true,visitsPastCap=false;
 function search(d,prior){
  if(best.length>=maximum){exhausted=false;return;}
  if(visited>=maxVisited||performance.now()>=deadline){visitsPastCap=true;exhausted=false;return;}
  if(d===order.length){
   const rows=partial.map(x=>({...x})),key=rows.map(x=>x.sourceKey).join('|');
   if(!signatures.has(key)){
    best.push({key,rows,weightProduct:rows.reduce((a,b)=>a*b.weight,1)});signatures.add(key);
   }return;
  }
  const j=order[d],old=prior?.rows[j];
  // During later searches prefer a *mechanically different* item/form/
  // ability/Speed signature before similar source variants; no probabilities
  // fabricated for unrepresented sets.
  const opts=prior?[...checked[j]].sort((a,b)=>Number(a.signature===old?.signature)-Number(b.signature===old?.signature)||b.weight-a.weight||a.sourceKey.localeCompare(b.sourceKey)):checked[j];
  for(const x of opts){
   if(visited>=maxVisited||performance.now()>=deadline){visitsPastCap=true;exhausted=false;break;}
   visited++;const item=id(x.registeredItem);if(item&&used.has(item))continue;
   if(item)used.add(item);partial[j]=x;search(d+1,prior);if(item)used.delete(item);
   if(best.length>=maximum||visitsPastCap)break;
  }
 }
 // One deterministic representative followed by signature-diversified
 // representatives. This output is deliberately not exhaustive set coverage.
 if(maximum===1)search(0,null);else{
  // Use one completion as the reference diversity signature without ever
  // declaring its source product a normalized conditional probability.
  const originalMaximum=maximum;maximum=1;search(0,null);maximum=originalMaximum;
  if(best.length&&!visitsPastCap)search(0,best[0]);
 }
 return {status:best.length?'represented-source-assignments':visitsPastCap?'source-search-budget-exhausted':'no-compatible-linked-source-assignment',
  assignments:best,visited,complete:exhausted&&!visitsPastCap,searchBudgetExhausted:visitsPastCap};
}
function coverage(support,representation){
 if(!support.verified)return {verified:false,total:null,represented:0,unknownIdentityTail:null,known:[],unknown:[]};
 const r=new Map((representation||[]).map(x=>[x.key,x]));
 const yes=[],no=[];
 for(const it of support.identities){
  const hit=r.get(it.key);
  if(hit?.worlds?.length)yes.push({key:it.key,worlds:hit.worlds.length});
  else no.push({key:it.key,reason:hit?.reason||'not sampled'});
 }
 return {verified:true,total:support.total,represented:yes.length,unknownIdentityTail:support.total?1-yes.length/support.total:1,known:yes,unknown:no};
}
module.exports={enumerate,assign,coverage,combinations};
