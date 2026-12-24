'use strict';
// Mechanics-first sparring. No policy weights, old runtime, neural model or
// hidden opposing set. This intentionally modest baseline is not esports AI.
const A=require('../../tools/offline_arena.cjs'),{actions}=require('../../src/python/kirlia/simulator/md_preview.cjs');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function preview(b,i,pub){
 const dex=b.dex,s=b.sides[i],foe=pub.six['p'+(2-i)].map(x=>dex.species.get(x)),edge=(type,f)=>dex.getImmunity(type,f)?2**dex.getEffectiveness(type,f):0,mean=x=>x.reduce((n,v)=>n+v,0)/Math.max(x.length,1);
 const profile=s.pokemon.map(m=>{
  const p=m.canMegaEvo?dex.species.get(m.canMegaEvo):m.species;
  const moves=m.moves.map(x=>dex.moves.get(x)),hit=foe.map(f=>Math.max(0,...moves.filter(x=>x.category!=='Status').map(x=>(x.basePower||55)/100*edge(x.type,f)*(p.types.includes(x.type)?1.5:1))));
  const safe=foe.map(f=>1/Math.max(.35,...f.types.map(t=>edge(t,p))));
  return {hit,safe,mega:!!m.canMegaEvo,setup:moves.some(x=>['tailwind','trickroom','followme','ragepowder'].includes(x.id)),fake:moves.some(x=>x.id==='fakeout'),ability:id(m.ability)};
 });
 let best=null,score=-Infinity;
 for(const a of actions){
  const all=a.map(x=>profile[x]),lead=all.slice(0,2),cover=mean(foe.map((_,k)=>Math.max(...all.map(x=>x.hit[k])))),def=mean(foe.map((_,k)=>Math.max(...all.map(x=>x.safe[k])))),opening=mean(foe.map((_,k)=>Math.max(...lead.map(x=>x.hit[k]))));
  let q=cover+.35*def+.38*opening+.15*Number(all.some(x=>x.mega))+.08*Number(lead.some(x=>x.fake))+.08*Number(lead.some(x=>x.setup));
  if(lead.some(x=>x.ability==='commander')&&a.slice(0,2).some(k=>s.pokemon[k].species.id==='dondozo'))q+=.25;
  if(q>score){score=q;best=a;}
 }
 return 'team '+best.map(x=>x+1).join('');
}
module.exports={preview,choose:A.ruleCmd};
