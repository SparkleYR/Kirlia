'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),{load,CANDIDATE}=require('../native_migration/runtime.cjs');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),id=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function build(dex,rows,variant){return rows.map(m=>{
 const s=dex.species.get(m.species),moves=m.moves.map(x=>dex.moves.get(x)),n=dex.natures.get(m.nature),atk=moves.filter(x=>x.category==='Physical').length,spa=moves.filter(x=>x.category==='Special').length;
 const off=n.plus==='atk'||n.plus==='spa'?n.plus:atk===spa?s.baseStats.atk>=s.baseStats.spa?'atk':'spa':atk>spa?'atk':'spa';
 const slow=n.minus==='spe'||m.moves.some(x=>id(x)==='trickroom')||s.baseStats.spe<=55;
 const fast=variant===1&&!slow;
 const evs=m.sp||((atk+spa)<2&&n.plus!=='atk'&&n.plus!=='spa'?(fast?{hp:32,spe:32,spd:2}:{hp:32,def:17,spd:17}):fast?{hp:2,[off]:32,spe:32}:{hp:32,[off]:32,spd:2});
 return {species:m.species,item:m.item,ability:m.ability,moves:m.moves,nature:m.nature,evs,level:50};
});}
function main(){
 const [input,output]=process.argv.slice(2),raw=fs.readFileSync(input),p=JSON.parse(raw),owner=load(process.env.KIRLIA_7AA,CANDIDATE),dex=owner.sim.Dex.mod('champions'),rows=[],rejected=[];
 for(const g of p.groups){
  const teams=g.teams.map((t,seat)=>{
   const variants=[0,1].map(i=>{
    const sets=build(dex,t.sourceSets,i);
    // Native validator can normalize a reported Mega ability to a legal base
    // choice. Explicitly diversify the unknown base ability in variant 1.
    for(const [j,m] of sets.entries()){
     const src=t.sourceSets[j],base=dex.species.get(m.species),mega=src.formOnMega?dex.species.get(src.formOnMega):null,opts=[...new Set(Object.values(base.abilities))];
     if(mega&&Object.values(mega.abilities).map(id).includes(id(src.ability))&&!opts.map(id).includes(id(src.ability)))m.ability=opts[i%opts.length];
    }
    const v=owner.team(sets);
    if(!v.valid||v.team.length!==6){rejected.push({id:g.id,seat,variant:i,problems:v.problems});return null;}
    const paste=owner.sim.Teams.export(v.team);if(!owner.team(paste).valid)throw Error('export rejected');
    const compact=v.team.map(m=>({species:dex.species.get(m.species).name,item:id(m.item),ability:id(m.ability),nature:m.nature,moves:m.moves.map(id),evs:m.evs}));
    const baseAbilityAssumptions=[],canonicalFormMappings=[];
    for(const [j,m] of compact.entries()){
      const src=t.sourceSets[j],base=dex.species.get(m.species),mega=src.formOnMega?dex.species.get(src.formOnMega):null;
      if(id(m.species)!==id(src.species)){
       if(id(base.baseSpecies)!==id(dex.species.get(src.species).baseSpecies)||m.ability!==id(src.ability))throw Error('source species drift');
       canonicalFormMappings.push({original:src.species,native:m.species,meaning:'native validator canonical form for reported ability'});
      }
      if(m.item!==id(src.item)||id(m.nature)!==id(src.nature)||JSON.stringify(m.moves)!==JSON.stringify(src.moves.map(id)))throw Error('source field drift '+JSON.stringify({actual:m,source:src}));
      if(m.ability!==id(src.ability)){
       if(!mega||!Object.values(mega.abilities).map(id).includes(id(src.ability))||!Object.values(base.abilities).map(id).includes(m.ability))throw Error('source ability drift '+JSON.stringify({actual:m,source:src}));
       baseAbilityAssumptions.push({slot:j,species:src.species,reportedMegaAbility:src.ability,nativeLegalBaseAbility:m.ability,otherLegalBaseAbilities:[...new Set(Object.values(base.abilities).map(id))].filter(x=>x!==m.ability),meaning:'source reports post-Mega ability, pre-Mega ability not established'});
      }
    }
    return {variant:i,paste,sha256:sha(paste),team:v.team,baseAbilityAssumptions,canonicalFormMappings,assumption:i?'speed allocated where not slow':'bulk-biased unpublished SP'};
   });
   return {...t,seat,unknownPoints:t.sourceSets.filter(x=>!x.sp).length,variants};
  });
  rows.push({...g,teams,valid:teams.every(t=>t.variants.every(Boolean))});
 }
 const outputData={schema:'md-early-regret-export-v1',native:CANDIDATE,panelSha256:sha(raw),groups:rows,rejected,seedPlan:p.seedPlan,preview:'fixed corrected scripted preview both seats; no claim team selection improvement',scope:'Native legal synthetic hidden SP variants of actual published registrations; evaluator-only export; never actual hidden game builds or live advice.'};
 fs.writeFileSync(output,JSON.stringify(outputData)+'\n',{flag:'wx'});
 console.log(JSON.stringify({groups:rows.length,valid:rows.filter(x=>x.valid).length,rejected:rejected.length,texts:rows.flatMap(g=>g.teams.flatMap(t=>t.variants.filter(Boolean))).length,distinct:new Set(rows.flatMap(g=>g.teams.flatMap(t=>t.variants.filter(Boolean).map(v=>v.sha256)))).size,sha256:sha(fs.readFileSync(output))}));
}
if(require.main===module)main();module.exports={build};
