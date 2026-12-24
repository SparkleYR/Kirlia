'use strict';
// Only source-proved public effects and the focal own request. No Battle or
// Side argument, no opposing held-item/request access, no probability weights.
const E=require('../meta_public_effects/public-effects.cjs'),{menu}=require('./request-boundary/raw-menu.cjs');
const unsupported=issues=>({facts:[],support:[],limitations:['Current type/binding projection withheld: '+issues.join('; ')],withheld:true});
function explain(dex,proof,ownRequest){
 if(proof.issues.length)return unsupported(proof.issues);
 const facts=[],support=[],limitations=[],n=s=>dex.species.get(s).name;
 for(const t of proof.type){
  facts.push(n(t.species)+' is currently '+t.type+'-type. '+dex.abilities.get(t.ability).name+' has already changed its type on this entry; it cannot activate again on this same unchanged entry.');
 }
 for(const t of proof.binding){
  const name=n(t.species),source=n(t.source.species),k=t.slot.endsWith('b')?1:0;
  facts.push(name+' is affected by '+source+'’s publicly observed Fire Spin (binding residual).');
  support.push(name+': current native expiry counter '+t.remaining.join(' or ')+'; residual divisor '+t.divisors.join(' or ')+' (floor(base maximum HP / divisor), minimum 1 HP, when residual damage actually applies). Passive damage prevention can block the damage; end or departure can clear the effect before more damage; this counter is not a promised number of damage ticks.');
  if(t.side==='own'){
   const q=ownRequest?.active?.[k];
   let offered=null;
   try{if(q)offered=menu(ownRequest).some(x=>x.split(', ')[k]?.startsWith('switch '));}catch{}
   if(q?.trapped===true)facts.push(name+'’s own visible request marks it trapped; a voluntary switch is not currently offered.');
   else if(offered===true)facts.push(name+' can choose a voluntary switch from its current own request despite the binding residual.');
   else if(offered===false)support.push(name+' has no voluntary switch in its current own menu; this alone does not establish why.');
  }else{
   const typed=proof.type.find(x=>x.slot===t.slot),types=typed?[typed.type]:dex.species.get(t.species).types;
   support.push(name+': '+(types.includes('Ghost')?'Ghost typing can permit a switch despite binding. ':'Binding does not prove trapping: Ghost typing or Shed Shell may permit escape. ')+'The opponent’s private switch request is not observed.');
  }
 }
 const uncertain=E.variants(proof).length>1;
 if(proof.binding.length)limitations.push('Residual/divisor support is not a held-item identification, probability distribution or exact hidden duration.');
 if(uncertain)limitations.unshift('Numerical search projections withheld while more than one native binding duration/divisor state remains supported.');
 return {facts,support,limitations,withheld:uncertain};
}
function get(owner,{publicLines,seat,ownRegistration,ownRequest}){
 try{
  const proof=E.evidence(owner,{publicLines,seat,ownRegistration});
  return {proof,view:explain(owner.sim.Dex.mod('champions'),proof,ownRequest)};
 }catch(e){return {proof:null,view:unsupported([e.message])};}
}
module.exports={get,explain};
