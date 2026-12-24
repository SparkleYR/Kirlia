'use strict';
// Secondary artifact for belief research. Uses the identical source filter and builder.
const fs=require('node:fs'),path=require('node:path');
const {native,readSet,eligible,hash}=require('./build_prior.cjs');
const src=require('../shared_slate_holdout/panel.json');
const priorPath=path.join(__dirname,'observed-sets.json'),priorBytes=fs.readFileSync(priorPath);
const prior=JSON.parse(priorBytes);
const {dex,validator}=native();
const indexes={},counts={}; const setKey=({species,formOnMega,item,nature,ability,moves,sp})=>JSON.stringify({species,formOnMega,item,nature,ability,moves,sp});
for(const [f,b] of Object.entries(prior.species))indexes[f]=new Map(b.sets.map((x,i)=>[setKey(x),i]));
function build(dir){
 const teams=[],events={};
 for(const e of src.sources.filter(eligible).sort((a,b)=>a.event.localeCompare(b.event))){
  const raw=fs.readFileSync(path.join(dir,e.event+'.json'));
  if(hash(raw)!==e.source_sha256||hash(fs.readFileSync(path.join(dir,e.event+'.details.html')))!==e.details_sha256)throw Error('pinned data changed');
  const rows=JSON.parse(raw);const seen=new Set();
  for(const row of rows){
   if(!['wins','losses','ties'].reduce((n,k)=>n+(row.record?.[k]||0),0))continue;
   if(seen.has(row.player))throw Error('duplicate registration');seen.add(row.player);
   if(!Array.isArray(row.decklist)||row.decklist.length!==6)continue;
   let sets;try{sets=row.decklist.map(m=>readSet(m,dex));}catch(err){if(['incompleteMon','unrecognizedField'].includes(err.message))continue;throw err;}
   if(validator.validateTeam(sets.map(({species,item,ability,nature,moves})=>({species,item,ability,nature,moves:[...moves],evs:{hp:1}}))))continue;
   const refs=sets.map(s=>{
    const family=dex.toID(dex.species.get(s.species).baseSpecies),index=indexes[family]?.get(setKey(s));
    if(index===undefined)throw Error('set missing from frozen prior');
    const key=family+'/'+index+'/'+e.event;counts[key]=(counts[key]||0)+1;
    return {family,index};
   });
   // This grouping is a public provider account-slug key, not proof of unique human identity.
   // Store only the digest, not the raw player identity.
   const playerKey=hash('kirlia/limitless-account/v1/'+String(row.player).toLowerCase()).slice(0,32);
   teams.push({event:e.event,playerKey,placing:Number.isInteger(row.placing)&&row.placing>=1?row.placing:null,sets:refs});
   events[e.event]=(events[e.event]||0)+1;
  }
 }
 // Exact equality with the frozen artifact; no independent expansion or source leakage.
 for(const [eid,e] of Object.entries(prior.events))if(events[eid]!==e.accepted)throw Error('event counts changed');
 for(const [family,b] of Object.entries(prior.species))for(const [index,s] of b.sets.entries())for(const [event,v] of Object.entries(s.events))if(counts[family+'/'+index+'/'+event]!==v)throw Error('joint evidence counts changed');
 if(teams.length!==prior.acceptedTeams)throw Error('total changed');
 return {schema:'kirlia.md.registration-teams.v1',priorSha256:hash(priorBytes),meaning:'One accepted whole historical public team per event registration; not a record of a played game. Player keys group identical provider account-slugs only. No hidden spreads or battle outcomes.',teams};
}
if(require.main===module){const [cache,dest]=process.argv.slice(2);if(!cache||!dest)throw Error('node build_registrations.cjs SOURCE_CACHE OUTPUT');const full=build(cache);fs.writeFileSync(dest,JSON.stringify(full)+'\n');console.log(full.teams.length,'teams;',new Set(full.teams.map(r=>r.playerKey)).size,'account keys');}
