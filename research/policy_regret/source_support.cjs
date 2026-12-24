'use strict';
// Pure adapter over public evidence-conditioned registered-set candidates.
// This module generates represented stress assignments, not posterior odds.
// Exact native hydration/legality belongs to the migrated reference runtime.
const {enumerate,assign,coverage}=require('./bring.cjs');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const ST=['hp','atk','def','spa','spd','spe'];
function spread(dex,r,allowed,hi){
 if(r.sp){
  const a=Object.fromEntries(ST.map(k=>[k,r.sp[k]??0]));
  return Object.values(a).every(v=>Number.isInteger(v)&&v>=0&&v<=32)&&Object.values(a).reduce((x,y)=>x+y,0)<=66&&(!Array.isArray(allowed)||allowed.includes(a.spe))?a:null;
 }
 const points=[...new Set(allowed||[])].filter(v=>Number.isInteger(v)&&v>=0&&v<=32).sort((a,b)=>a-b);
 if(!points.length)return null;
 const spe=points[hi?points.length-1:0],ms=r.moves.map(n=>dex.moves.get(n));
 const offense=ms.filter(m=>m.category==='Physical').length>ms.filter(m=>m.category==='Special').length?'atk':'spa';
 const v=Object.fromEntries(ST.map(k=>[k,k==='spe'?spe:0]));let left=66-spe;
 for(const k of [offense,'hp','def','spd',offense==='atk'?'spa':'atk']){v[k]=Math.min(32,left);left-=v[k];}
 return v;
}
function parse(prior,key){
 const [f,i]=key.split('/');const row=prior.species?.[f]?.sets?.[+i];return row??null;
}
function fromBelief({dex,prior,belief,preview,seen,issues=[],maximumWorlds=2,maxVisited=50000,deadline=Infinity}={}){
 const fam=name=>id(dex.species.get(name).baseSpecies),support=enumerate({preview,seen,familyOf:fam,issues});
 if(!support.verified)return {support,representation:[],coverage:coverage(support,[])};
 const observed=new Map(support.identities[0].observed.map(m=>[m.family,m]));
 // The opposing local policy knows its OWN registered six. Sample a legal
 // six-member source conjunction once and reuse it for each lawful identity
 // completion. Preview-only unbrought species are not leaked to the focal
 // policy's assumed active or bench, and all six original items respect
 // registration Item Clause, including fainted and unbrought members.
 const members=preview.map(species=>observed.get(fam(species))||{species:id(species),family:fam(species),active:false,fainted:false});
 const memberUnknown=members.map(m=>({family:m.family,unknown:belief.member?.[m.family]?.unknown??null}));
 const pools=members.map(m=>{
  const sp=dex.species.get(m.species),e=belief.member?.[m.family];
  return (e?.entries||[]).flatMap(v=>{
   const r=parse(prior,v.key);if(!r||(!sp.isMega&&id(r.species)!==id(sp.name))||(sp.isMega&&id(r.formOnMega)!==id(sp.name)))return [];
   const allowed=e.points?.[v.key],lo=spread(dex,r,allowed,false),hi=spread(dex,r,allowed,true);if(!lo||!hi)return [];
   return [{sourceKey:v.key,registeredItem:r.item,weight:v.p,signature:[r.item,r.formOnMega,r.ability,r.nature,lo.spe,hi.spe].join('/'),row:r,low:lo,high:hi}];
  });
 });
 const full=assign({members,pools,maximum:maximumWorlds,maxVisited,deadline}),representation=[];
 const registered=full.assignments.map((a,k)=>{
  const sourceKeys=a.rows.map(x=>x.sourceKey);
  const whole=(belief.whole?.entries||[]).some(x=>sourceKeys.every(key=>x.key.split('|').includes(key)));
  const registration=members.map((m,j)=>({
   registeredSpecies:a.rows[j].row.species,family:m.family,registeredItem:a.rows[j].row.item,
   registeredAbility:a.rows[j].row.ability,formOnMega:a.rows[j].row.formOnMega??null,moves:[...a.rows[j].row.moves],
   nature:a.rows[j].row.nature||'Serious',natureAssumption:a.rows[j].row.nature?'source':'unknown neutral stress assumption',
   sp:k%2?a.rows[j].high:a.rows[j].low,spSource:a.rows[j].row.sp?'published':'legal endpoint stress assumption'}));
  return {id:'linked-'+k,sourceKeys,priorWeight:a.weightProduct,priorMeaning:whole?'product rank of source-compatible members with a matching whole registration':'product rank of individually linked represented members; not a joint posterior',observedWholeConjunction:whole,registration};
 });
 for(const it of support.identities){
  const worlds=registered.map(w=>({...w,
   members:members.flatMap((m,j)=>it.familySet.includes(m.family)?[{species:m.species,family:m.family,active:!!m.active,fainted:!!m.fainted,...w.registration[j]}]:[])}));
  // Diagnostic four-only coverage is distinct from a source-backed opposing
  // public policy, which requires a compatible full six.
  let fourOnly=null;
  if(!worlds.length&&performance.now()<deadline){
   const idx=members.map((m,j)=>it.familySet.includes(m.family)?j:null).filter(j=>j!==null);
   const z=assign({members:idx.map(j=>members[j]),pools:idx.map(j=>pools[j]),maximum:1,maxVisited,deadline});
   fourOnly={represented:z.assignments.length>0,status:z.status};
  }
  representation.push({key:it.key,knownFour:it.familySet,worlds,memberUnknown,reason:worlds.length?null:full.status,conditionalSetSearchComplete:full.complete,sourceSearchBudgetExhausted:!!full.searchBudgetExhausted,fourOnly});
 }
 return {support,representation,coverage:coverage(support,representation),fullSourceAssignments:registered.length};
}
module.exports={fromBelief,spread};
