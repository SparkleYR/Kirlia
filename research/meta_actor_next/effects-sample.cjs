'use strict';
// Exact candidate-only actor world/scoring module. Input is one public-derived
// sample, focal own registered six, declassified spectator prefix. No actual
// opponent/team/choice/RNG or arbitrary assignment enters this module.
const E=require('../meta_public_effects/public-effects.cjs'),F=require('../md_rule_audit/flashfire_adapter.cjs');
const {actionWeights}=require('../../src/python/kirlia/simulator/manual-policy.cjs'),{actions,key,privateWorldBoard}=require('../../tools/recovery_actions.cjs');
function hydrate(owner,{sample,seat,ownTeam,publicLines}){
 const proof=E.evidence(owner,{publicLines,seat,ownRegistration:ownTeam});
 if(proof.issues.length)throw Error('Public effects reconstruction withheld: '+proof.issues.join('; '));
 const variants=E.variants(proof);
 // Never pick a plausible but unobserved hidden-duration/item world. A
 // policy with multiple distinct latent variants needs separate validation.
 if(variants.length!==1)throw Error('Public binding uncertainty: frozen actor abstains from multiple duration/divisor states');
 const n=F.normalize(publicLines),v=F.reduce(owner.sim.Dex.mod('champions'),n.lines,seat,ownTeam),boostProofs=[];
 if(n.issues.length||v.issues.length)throw Error('unsupported Fire Boost public reconstruction');
 for(const [relative,actual] of [['own','p'+(seat+1)],['opponent','p'+(2-seat)]]){
  for(const [species,row] of Object.entries(sample.ledger.pokemon[relative]||{})){
   const vol={...row.volatiles};delete vol.abilityflashfire;delete vol.flashfire;delete vol.fireboost;
   const fire=v.records[actual]?.[species]?.volatiles?.flashfire;
   if(fire){vol.flashfire=fire;boostProofs.push({side:relative,species,turn:fire.turn});}row.volatiles=vol;
  }
 }
 const p=E.prepare(sample.scenario,sample.ledger,proof),world=E.createPosition(owner,p.scenario,p.ledger,proof,variants[0]);
 try{
  for(const fire of boostProofs){const m=world.sides[fire.side==='own'?0:1].active.find(x=>x?.species.id===fire.species);if(!m?.volatiles.flashfire)throw Error('Witnessed native Fire Boost absent');}
  const observed=t=>world.sides[t.side==='own'?0:1].active.find(x=>x?.species.id===t.species);
  for(const t of proof.type){const m=observed(t);if(!m||m.getTypes().join('/')!==t.type||m.abilityState[t.ability]!==true)throw Error('Witnessed type or consumed ability absent');}
  for(const t of proof.binding){const m=observed(t),s=m?.volatiles?.partiallytrapped;if(!s||s.duration!==variants[0][t.slot].duration||s.boundDivisor!==variants[0][t.slot].divisor)throw Error('Witnessed singleton binding absent');}
  return {world,scenario:p.scenario,ledger:p.ledger,boostProofs,proof};
 }catch(e){world.destroy();throw e;}
}
function score(owner,q){
 const began=performance.now();if(began>=q.deadlineAt)throw Error('deadline');
 const h=hydrate(owner,q),b=h.world;
 try{
  if(performance.now()>=q.deadlineAt)throw Error('deadline');
  const menu=owner.legal(b,0).filter(c=>h.scenario.allow_mega?.own||!c.includes('mega')),allowed=new Set(menu),weights=[...actionWeights(owner,b,menu,h.ledger)].filter(([c,w])=>allowed.has(c)&&Number.isFinite(w)).sort((a,z)=>z[1]-a[1]||a[0].localeCompare(z[0]));
  const slate=[],seen=new Set(),pub=privateWorldBoard(b);
  for(const [cmd] of weights){if(performance.now()>=q.deadlineAt)throw Error('deadline');const semantic=actions(b.p1,cmd,pub);if(!semantic)continue;const k=key(semantic);if(seen.has(k))continue;seen.add(k);slate.push(semantic);if(seen.size>=12)break;}
  if(performance.now()>=q.deadlineAt)throw Error('deadline');
  return {slate,boostProofs:h.boostProofs,typeProofs:h.proof.type,bindingProofs:h.proof.binding,elapsedMs:performance.now()-began};
 }finally{b.destroy();}
}
module.exports={hydrate,score};
