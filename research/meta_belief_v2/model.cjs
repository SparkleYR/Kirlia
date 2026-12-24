'use strict';
const previous=require('../meta_belief/belief.cjs');
const {extract,points}=require('./order.cjs');
function renorm(d,allowed){
 const entries=d.entries.filter(x=>allowed(x.key)),z=entries.reduce((a,x)=>a+x.p,d.unknown);
 return {unknown:z?d.unknown/z:1,entries:entries.map(x=>({key:x.key,p:x.p/z})).sort((a,b)=>b.p-a.p||a.key.localeCompare(b.key))};
}
function forecast(args){
 const first=previous.forecast({...args,mode:'team'}),{orders,diagnostics}=extract(args),totals={certified:0,unsupported:0,differentBracket:0,removed:0,narrowed:0};
 const excluded=new Set();
 for(const [family,member] of Object.entries(first.member)){
  const valid=new Map();
  for(const [key,initial] of Object.entries(member.points)){
   const s=args.model.byFamily.get(family)?.get(key);if(!s)continue;
   const r=points(args.dex,s,orders,initial);
   totals.certified+=r.certified;totals.unsupported+=r.unsupported;totals.differentBracket+=r.differentBracket;
   if(r.points.length){valid.set(key,r.points);if(r.points.length<initial.length)totals.narrowed++;}
   else{excluded.add(key);totals.removed++;}
  }
  first.member[family]={...renorm(member,key=>!excluded.has(key)),points:Object.fromEntries(valid)};
 }
 first.whole=renorm(first.whole,key=>key.split('|').every(k=>!excluded.has(k)));
 first.observed.orders=orders;
 first.orderDiagnostics={...diagnostics,...totals};
 return first;
}
module.exports={forecast};
