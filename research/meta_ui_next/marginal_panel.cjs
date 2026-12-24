'use strict';
// Display-only facts from a deliberately bounded, dated *marginal* sidecar.
// Never pass these facts to the simulator, actor, or joint registered-set prior.
const rank={
 'fractional-order':100,'intrinsic-speed-item':98,'duration':95,'ability-condition':90,
 'move-property':86,'item-interaction':80,'intrinsic-speed-nature':72
};
function summarize(result){
 if(!result||result.phase!=='turn'||!Array.isArray(result.marginalFacts)||!result.marginalFacts.length)return null;
 const eligible=result.marginalFacts.filter(r=>r?.evidence==='listed marginal; joint unknown'&&typeof r.label==='string'&&typeof r.species==='string'&&Number.isFinite(r.reportedPercent)&&r.reportedPercent>0&&r.reportedPercent<=100&&r.conditional?.kind in rank);
 const score=x=>rank[x.conditional.kind]+(/public current/.test(x.visibility)?-5:0)+(/withheld/.test(x.effect)?-10:0);
 eligible.sort((a,b)=>score(b)-score(a)||b.reportedPercent-a.reportedPercent||a.label.localeCompare(b.label));
 const slots=new Map();for(const r of eligible){if(!slots.has(r.slot))slots.set(r.slot,[]);slots.get(r.slot).push(r);}
 const visible=[];for(let i=0;visible.length<3;i++){let found=false;for(const arr of slots.values())if(arr[i]&&visible.length<3){visible.push(toRow(arr[i]));found=true;}if(!found)break;}
 return visible.length?{date:result.date,attribution:result.attribution,rows:visible,totalEligible:eligible.length}:null;
}
function toRow(f){
 const c=f.conditional,label=f.species+' · '+f.label;
 let condition=String(c.condition||'Native single-field witness only.');
 if(c.kind.startsWith('intrinsic-speed')&&Number.isFinite(c.range?.min)&&Number.isFinite(c.range?.max))condition=c.range.min+'–'+c.range.max+' intrinsic Speed. '+condition;
 if(c.kind==='duration'&&Array.isArray(c.conditions)&&c.conditions.length){
  const pairs=[...new Set(c.conditions.map(x=>x.ordinary+'→'+x.ifItemActiveAtCreation+' turns'))];if(pairs.length)condition=pairs.join(' / ')+'. '+condition;
 }
 if(c.kind==='move-property'&&Number.isFinite(c.basePriority))condition='Base priority '+(c.basePriority>0?'+':'')+c.basePriority+'. '+condition;
 if(/withheld|public field\/status/.test(f.effect||''))condition+=' '+f.effect;
 return {label,reportedPercent:f.reportedPercent,condition,visibility:String(f.visibility||''),sourceDate:f.sourceDate};
}
module.exports={summarize};
