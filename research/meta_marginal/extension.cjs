'use strict';
// Offline, read-only sidecar; never changes tournament hypotheses or computes a joint world.
const {normalize,reduce}=require('../../tools/recovery_projection.cjs');
const {runtime}=require('../../tools/offline_arena.cjs');
const prior=require('../meta_only/observed-sets.json');
const catalog=require('./catalog.json');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
let defaultOwner;
const megaSources=new Map();for(const b of Object.values(prior.species))for(const s of b.sets)if(s.formOnMega){
 const k=id(s.formOnMega),v=megaSources.get(k)||new Set();v.add(id(s.species));megaSources.set(k,v);
}
const alwaysUnknown='Listed marginal, joint unknown. Source percentages refer to an individual displayed ranked category, never a chosen action, Mega activation, full set, or probability of this world. Outside the capped source rows remains unknown.';
function analyzeMarginal({publicLines,ownRegistration,ownRequest={},seat=0,owner}={}){
 const begin=performance.now(),out={schema:catalog.schema,date:catalog.date,attribution:catalog.attribution,phase:'waiting',marginalFacts:[],unknown:[alwaysUnknown],withheld:0,cap:10,ruledOut:[]};
 const end=()=>({...out,elapsedMs:Math.round((performance.now()-begin)*100)/100});
 if(![0,1].includes(seat)||!Array.isArray(publicLines)||!Array.isArray(ownRegistration))throw Error('Local public prefix and own registration required');
 const own='p'+(seat+1),foe='p'+(2-seat);
 if(ownRequest.side?.id&&ownRequest.side.id!==own)throw Error('Wrong seat: opposing request rejected');
 if(publicLines.some(l=>typeof l!=='string'||/^\|(split|request|sideupdate|updatepoke|choice)\|/.test(l)))throw Error('Private channel rejected');
 if(publicLines.some(l=>/^\|(win\||tie(?:\||$))/.test(l))){out.phase='finished';return end();}
 if(ownRequest.teamPreview){out.phase='preview';return end();}
 if(ownRequest.forceSwitch){out.phase='replacement';return end();}
 owner??=defaultOwner??=runtime();if(owner.formatId!=='gen9championsvgc2026regmd')throw Error('M-D runtime required');
 const d=owner.sim.Dex.mod('champions'),norm=normalize(publicLines),view=reduce(d,norm.lines,seat,ownRegistration);
 if(!view.turn)return end();out.phase='turn';
 if(norm.issues.length||view.issues.length){out.unknown.push('Ambiguous public state; marginal annotation withheld.');return end();}
 for(const letter of ['a','b']){
  const slot=foe+letter,r=view.records[foe]?.[norm.raw[slot]?.species];if(!r?.active||r.fainted)continue;
  if(view.pairs[foe]?.partner===r){out.unknown.push(slot+': swallowed Commander passenger has no separate action; marginal notes withheld.');continue;}
  if(Object.keys(r.volatiles||{}).some(k=>['transform','typechange','typeadd','powertrick','speedSwap','powersplit','guardsplit'].includes(k))){out.unknown.push(slot+': unsupported transformed/modified state; marginal notes withheld.');continue;}
  const current=d.species.get(r.species);let source=current.id;
  if(current.isMega){
   const bases=megaSources.get(current.id);if(!bases||bases.size!==1){out.unknown.push(slot+': no unique base registration form for this revealed Mega.');continue;}source=[...bases][0];
  }
  const ev=catalog.species[source];if(!ev)continue;
  for(const f of ev.facts){
   const knownItem=r.item===null||r.item===undefined?null:id(r.item);
   let visibility='unrevealed; listed marginal only',effect='conditional only; not evaluated on current board';
   const c=structuredClone(f.conditional);
   if(f.field==='held_item'){
    // Current possession matters, not the item once held. Do not infer original
    // registration after transfer; consumed item and Mega form block alternative active items.
    if(current.isMega||knownItem===''||(knownItem!==null&&knownItem!==f.id)){out.withheld++;continue;}
    if(knownItem===f.id)visibility='public current item; originally registered item not inferred';
    if(view.field.magicroom||r.embargo||r.ability==='klutz'&&!r.suppressed&&!r.replaced){
     effect='item effect withheld while known suppression is active; creation-time effects may persist';
    }
    if(c.kind==='intrinsic-speed-item'&&c.form!==current.name){out.withheld++;continue;}
   }else if(f.field==='ability'){
    if(current.isMega||r.replaced||r.suppressed||r.ability&&id(r.ability)!==f.id){out.withheld++;continue;}
    if(r.ability&&id(r.ability)===f.id)visibility='public current ability';
   }else if(f.field==='move'){
    if(r.moves.includes(f.id))visibility='public executed move; present availability not certified';
    // Do not deduce a full original four from observed actions (called/changed
    // move ambiguity). Four direct reveals are not treated as an impossibility proof.
    if(r.volatiles?.encore?.move&&id(r.volatiles.encore.move)!==f.id)effect='move availability withheld under observed Encore';
   }else if(f.field==='stat_alignment'){
    const range=c.rangeByForm?.[current.name];delete c.rangeByForm;
    if(!range){out.withheld++;continue;}c.range=range;c.form=current.name;
   }
   if(c.kind.startsWith('intrinsic-speed')&&(r.status||r.boosts?.spe||view.field.trickroom||view.field.magicroom||view.sides.opponent?.tailwind)){
    effect+='; intrinsic example only; public field/status/boost can change actual order';
   }
   out.marginalFacts.push({slot,species:current.name,registeredSpeciesLabel:ev.species,category:f.field,label:f.label,id:f.id,
      reportedPercent:f.reportedPercent,rank:f.rank,source:ev.source,sourceDate:catalog.date,
      evidence:'listed marginal; joint unknown',mechanicalSupport:'native single-field witness, not a measured combined set',
      visibility,effect,conditional:c});
  }
 }
 if(out.marginalFacts.length>out.cap)throw Error('fact cap violated');
 return end();
}
module.exports={analyzeMarginal};
