'use strict';
// Gap-to-native witness checks. Mechanical existence != empirically observed joint build.
// No candidate set is persisted, promoted or handed to the practice engine.
const fs=require('node:fs'),path=require('node:path'),{native,hash}=require('../meta_only/build_prior.cjs');
const priorFile=path.join(__dirname,'../meta_only/observed-sets.json'),p=JSON.parse(fs.readFileSync(priorFile));
const {dex,validator}=native(),id=x=>dex.toID(x);
const all=Object.values(p.species).flatMap(x=>x.sets);
const mappings={move:'moves',held_item:'items',stat_alignment:'natures',ability:'abilities'};
const trigger={
 choicescarf:'speed multiplier while active',ironball:'speed reduction while active',machobrace:'speed reduction if legal',
 laggingtail:'move-order effect; not a speed stat',fullincense:'move-order effect; not a speed stat',quickclaw:'probabilistic action order; not a speed stat',
 adrenalineorb:'conditional Speed boost',whiteherb:'possible item-consumption/Unburden interaction; not universally active',
 grassyseed:'possible consumption/Unburden interaction',psychicseed:'possible consumption/Unburden interaction',
 electricseed:'possible consumption/Unburden interaction',mistyseed:'possible consumption/Unburden interaction',
 poweranklet:'Speed reduction if legal',powerweight:'Speed reduction if legal',powerband:'Speed reduction if legal',
 powerbelt:'Speed reduction if legal',powerbracer:'Speed reduction if legal',powerlens:'Speed reduction if legal'
};
const DURATION={terrainextender:'extends eligible terrain duration',damprock:'extends eligible rain duration',heatrock:'extends eligible sun duration',smoothrock:'extends eligible sand duration',icyrock:'extends eligible snow duration',lightclay:'extends eligible screens duration'};
const baseFields=m=>({species:m.species,item:m.item,ability:m.ability,nature:m.nature,moves:[...m.moves],evs:{hp:1}});
function legalWitness(s,category,value,exact){
 const field={held_item:'item',stat_alignment:'nature',ability:'ability'}[category];
 const entity=dex[mappings[category]].get(value);
 if(!entity.exists)return {nativeKnown:false,sourceName:value,status:'unrecognized native field'};
 if(exact.some(m=>(category==='move'?m.moves:[m[field]]).some(v=>id(v)===entity.id)))return {nativeKnown:true,sourceName:value,canonical:entity.name,status:'alias of observed prior value'};
 for(const m of exact){
  if(category==='move'){
   for(let i=0;i<4;i++){
    const test=baseFields(m);test.moves[i]=entity.name;
    if(!validator.validateSet(test,{}))return {nativeKnown:true,sourceName:value,canonical:entity.name,status:'single-field legal witness'};
   }
  }else{
   const test=baseFields(m);test[field]=entity.name;
   if(!validator.validateSet(test,{}))return {nativeKnown:true,sourceName:value,canonical:entity.name,status:'single-field legal witness'};
  }
 }
 return {nativeKnown:true,sourceName:value,canonical:entity.name,status:'no single-field witness; unknown joint legality'};
}
function audit(study){
 if(study.priorSha256!==hash(fs.readFileSync(priorFile)))throw Error('wrong joint prior');
 const out={schema:'kirlia.md.ranked-native-gap-audit.v1',studyDate:study.date,priorSha256:study.priorSha256,
 meaning:'Single change to at least one native-legal registered set has a legal set witness. This demonstrates neither a full legal six-team configuration nor a real observed joint set; no witness is not a contradiction.',
 records:[],totals:{},coverage:{}};
 for(const r of study.records){
  const s=dex.species.get(r.species);
  if(!s.exists)throw Error('unrecognized provider species: '+r.species);
  const exact=all.filter(m=>id(m.species)===s.id);
  if(exact.reduce((a,b)=>a+b.count,0)!==r.priorExactSpeciesRegistrations)throw Error('species source count mismatch');
  const q={species:s.name,speciesRank:r.datedRank,registeredPokemon:r.priorExactSpeciesRegistrations,baseSpeed:s.baseStats.spe,gaps:{},timing:[]};
  for(const [cat,v] of Object.entries(r.coverage)){
   q.gaps[cat]=v.absentNames.map(name=>legalWitness(s,cat,name,exact));
   if(q.gaps[cat].length!==v.absentFromExactSpeciesPrior)throw Error('gap count mismatch');
   for(const check of q.gaps[cat]){
    const k=id(check.canonical||check.sourceName);
    if(cat==='held_item'&&check.nativeKnown){const item=dex.items.get(k);const f=item.megaStone?.[s.name];if(f)check.mechanism='Potential '+f+' if legally transformed';else if(DURATION[k])check.mechanism=DURATION[k];else if(trigger[k])check.mechanism=trigger[k];}
    if(cat==='move'&&check.nativeKnown){const move=dex.moves.get(k);check.moveCategory=move.category;check.priority=move.priority;check.target=move.target;}
   }
   for(const check of q.gaps[cat])out.totals[check.status]=(out.totals[check.status]||0)+1;
   out.coverage[cat]??={reported:0,covered:0,absent:0};
   const t=out.coverage[cat];t.reported+=v.rowCount;t.covered+=v.coveredByExactSpeciesPrior;t.absent+=v.absentFromExactSpeciesPrior;
  }
  for(const row of r.timingItems){
   const item=dex.items.get(row.name),mega=item.megaStone?.[s.name],form=mega?dex.species.get(mega):null;
   const obs=exact.filter(m=>id(m.item)===item.id).reduce((a,b)=>a+b.count,0);
   if(form){
    q.timing.push({item:item.name,type:'Mega option if chosen/legal in observed state',form:form.name,megaBaseSpeed:form.baseStats.spe,megaAbilities:Object.values(form.abilities),priorItemCount:obs});
   }else if(trigger[item.id]){
    q.timing.push({item:item.name,type:trigger[item.id],priorItemCount:obs});
   }else{
    q.timing.push({item:row.name,type:item.exists?'not a directly validated timing/form mechanism':'unrecognized timing candidate',priorItemCount:obs});
   }
  }
  out.records.push(q);
 }
 return out;
}
if(require.main===module){const [input,dest]=process.argv.slice(2);const a=audit(JSON.parse(fs.readFileSync(input)));fs.writeFileSync(dest,JSON.stringify(a,null,2)+'\n');console.log(JSON.stringify({totals:a.totals,coverage:a.coverage}));}
module.exports={audit};
