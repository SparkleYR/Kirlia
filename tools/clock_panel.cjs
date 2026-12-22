'use strict';
/* New clock-budget synthetic holdout roster stress panel. No gameplay or policy output is
 * consulted during selection. Individual sets come from frozen public priors;
 * complete species combinations must be absent from those priors.
 */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {gunzipSync}=require('node:zlib');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const ROOT=path.resolve(__dirname,'..');
const FIXTURE=path.join(ROOT,'tests/fixtures/competitive/md-clock-holdout-v1.json');
const LEGACY=path.join(ROOT,'tests/fixtures/competitive/md-synthetic-v1.json');
const EXTERNAL=path.join(ROOT,'tests/fixtures/competitive/md-external-smoke-20261222.json');
const FIRST_MATCHED_BLOCKS=['trick-room-clock-2','tailwind-clock-2','rain-clock-2','snow-clock-2','commander-clock-2','redirection-clock-2'];
const FIELD=path.join(ROOT,'src/python/kirlia/resources/md-field.json.gz');
const PUBLIC=path.join(ROOT,'src/python/kirlia/resources/md-opponent-evidence.json.gz');
const PRACTICE=path.join(ROOT,'src/python/kirlia/resources/md-practice.json');
const FORMAT='gen9championsvgc2026regmd';
const SIMREV='362d3972f02ecc7a1cf69de7d4415e37754202df';
const BASE='452e6148858a842d372a2b5a23662c125fcffe17';
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const readGzip=p=>JSON.parse(gunzipSync(fs.readFileSync(p)));
const rosterKey=xs=>xs.map(x=>typeof x==='string'?x:x.species).map(x=>x.toLowerCase().replace(/[^a-z0-9]/g,'')).sort().join('/');
/* Each template declares a core, never tournament results. + requires the
 * exact move/ability/item tag from the set signature. Earlier -1 homes remain development; newly specified rows are holdout. Locked before matches.
 */
const templates={
 'trick-room':[
  'slowkinggalar+trickroom rhyperior scrafty torkoal primarina trevenant',
  'farigiraf+trickroom porygonz conkeldurr hatterene garganacl arboliva'
 ],
 'tailwind':[
  'corviknight+tailwind terrakion gengar scizor primarina bellibolt',
  'noivern+tailwind sneasler tyranitar rotomwash meowscarada heatran'
 ],
 'rain':[
  'politoed+drizzle basculegionf+swiftswim milotic araquanid archaludon jolteon',
  'pelipper+drizzle beartic+swiftswim toxicroak swampert porygonz klefki'
 ],
 'sun':[
  'ninetales+drought venusaur+chlorophyll arcaninehisui gholdengo tsareena krookodile',
  'charizard+charizarditey scovillain+chlorophyll leafeon corviknight primarina tinkaton'
 ],
 'snow':[
  'abomasnow+snowwarning beartic+slushrush glaceon arcanine sableye goodrahisui',
  'ninetalesalola+snowwarning froslass+auroraveil baxcalibur milotic volcarona conkeldurr'
 ],
 'commander':[
  'dondozo tatsugiristretchy+commander heatran regieleki maushold dragonite',
  'dondozo tatsugiridroopy+commander corviknight armarouge whimsicott toxicroak'
 ],
 'screens':[
  'grimmsnarl+lightscreen+reflect tyranitar+dragondance dragonite milotic gholdengo scrafty',
  'klefki+lightscreen+reflect kommoo lucario primarina heatran annihilape'
 ],
 'setup':[
  'garchomp+swordsdance clefable+followme gardevoir heatran baxcalibur dragalge',
  'tyranitar+dragondance sableye+willowisp gholdengo+nastyplot armarouge kommoo rillaboom'
 ],
 'priority':[
  'lopunny+fakeout dragonite+extremespeed kingambit+suckerpunch bellibolt gyarados houndoom',
  'scrafty+fakeout scizor+bulletpunch basculegion+aquajet heatran garchomp primarina'
 ],
 'redirection':[
  'clefable+followme gholdengo+nastyplot araquanid salamence scrafty raichu',
  'maushold+followme tyranitar+dragondance volcarona+ragepowder metagross milotic flygon'
 ],
 'defensive':[
  'garganacl+recover+saltcure corviknight+roost milotic+recover arboliva+strengthsap bellibolt arcanine',
  'toxapex+recover goodrahisui+bodypress sableye+willowisp slowking vaporeon gyarados'
 ]
};
function generate() {
 const owner=new Simulator(path.join(ROOT,'out/engine/md/upstream'),FORMAT);
 const dex=owner.sim.Dex.mod('champions'),field=readGzip(FIELD),pub=readGzip(PUBLIC);
 const priorKeys=new Set(field.rosters.map(([roster])=>rosterKey(roster)));
 const publicKeys=new Set(pub.top_sheets.map(rows=>rosterKey(rows.map(r=>r[0]))));
 const practice=owner.sim.Teams.import(JSON.parse(fs.readFileSync(PRACTICE)).paste);
 const legacy=JSON.parse(fs.readFileSync(LEGACY)),external=JSON.parse(fs.readFileSync(EXTERNAL));
 const externalKeys=external.games.flatMap(g=>g.roster_keys);
 const seen=new Set([rosterKey(practice),...legacy.rosters.map(r=>r.roster_key),...externalKeys]);
 // Reuse only frozen development homes; previous holdout games are contaminated for this phase.
 const rosters=legacy.rosters.filter(r=>r.split==='development').map(r=>structuredClone(r));
 const existing=[...legacy.rosters];
 const baseKey=team=>team.map(m=>owner.sim.toID(dex.species.get(m.species).baseSpecies)).sort();
 const overlap=(a,b)=>a.filter(x=>b.includes(x)).length;
 function candidate(spec,variant) {
   const [species,...required]=spec.split('+'), counts=new Map();
   for(const [sig,,n] of field.sheets[species]||[]) {
     if(required.some(tag=>!sig.includes(tag)))continue;
     const key=JSON.stringify(sig); counts.set(key,(counts.get(key)||0)+n);
   }
   const rows=[...counts].sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:1)).slice(0,32);
   if(!rows.length)throw Error('No prior set for '+spec);
   // Alternating build preferences; ties fixed by signature rather than outcomes.
   return rows.map(([encoded])=>{
     const [ability,item,nature,...moves]=JSON.parse(encoded);
     const name=dex.species.get(species).name;
     const nat=dex.natures.get(nature);
     const off=moves.map(m=>dex.moves.get(m)).filter(m=>m.category!=='Status');
     const best=off.filter(m=>m.category==='Physical').length>off.filter(m=>m.category==='Special').length?'atk':'spa';
     const offense=off.length?(nat.plus==='spa'||nat.plus==='atk'?nat.plus:best):'spd';
     const slow=nat.minus==='spe'||moves.includes('trickroom');
     const evs=off.length>1?(variant===1||slow?{hp:32,[offense]:32,def:2}:{[offense]:32,spe:32,hp:2}):{hp:32,def:17,spd:17};
     return {species:name,ability:dex.abilities.get(ability).name,item:dex.items.get(item).name,
       nature:nat.name,moves:moves.map(m=>dex.moves.get(m).name),level:50,evs};
   });
 }
 function choose(specs,variant) {
   const rows=specs.map(spec=>candidate(spec,variant));
   let attempts=0,lastProblems=[];
   function backtrack(i,team,items) {
     if(++attempts>50000)throw Error('Too many set combinations for '+specs.join(' '));
     if(i===rows.length){const v=owner.team(team);lastProblems=v.problems;return v.valid?team:null;}
     for(const row of rows[i]){
       if(row.item&&items.has(row.item))continue;
       const next=new Set(items);if(row.item)next.add(row.item);
       const out=backtrack(i+1,team.concat(row),next);if(out)return out;
     }
     return null;
   }
   const result=backtrack(0,[],new Set());
   if(!result)throw Error('No legal team for '+specs.join(' ')+': '+lastProblems.join('; '));
   return result;
 }
 for (const [archetype,variants] of Object.entries(templates)) for(const [i,template] of variants.entries()) {
   const specs=template.split(' '),team=choose(specs,i),key=rosterKey(team);
   const composition=baseKey(team);
   if(existing.some(r=>overlap(composition,baseKey(r.team))>4))throw Error('Near-duplicate prior synthetic composition '+key);
   existing.push({team});
   if(seen.has(key)||priorKeys.has(key)||publicKeys.has(key))throw Error('Overlapping roster '+key);
   seen.add(key);
   rosters.push({id:archetype+'-clock-'+(i+2),archetype,split:'holdout',
     team,lead:'1234',altLead:'3412',roster_key:key,required_tags:specs,
     build:i===1?'bulky':'offensive-or-support',
     prior_overlap:{full_roster_in_field:false,full_roster_in_public:false,full_roster_in_legacy:false,full_roster_in_external:false,individual_sets_from_field:true}});
 }
 return {metadata:{schema:1,format:FORMAT,simulator_revision:SIMREV,baseline:BASE,
   provenance:'Fresh synthetic sixes recombined from published prior sets, not external human tournaments; no proof against private training data. Prior development -1 sheets reused unmodified; all prior holdouts excluded.',
   selection:'Fixed archetype cores and heldout split selected without policy outcomes; deterministic signature frequency, item clause, exact pinned validator; all novel synthetic sixes differ from prior/new synthetic rosters by at least two base species.',first_matched_blocks:FIRST_MATCHED_BLOCKS,
   sources:{legacy_sha256:sha(fs.readFileSync(LEGACY)),external_sha256:sha(fs.readFileSync(EXTERNAL)),field_sha256:sha(fs.readFileSync(FIELD)),public_sha256:sha(fs.readFileSync(PUBLIC)),practice_sha256:sha(fs.readFileSync(PRACTICE))}},
   seeds:[62311,62363,62401,62459],rosters};
}
function loadPanel(){return JSON.parse(fs.readFileSync(FIXTURE));}
function verify(panel,owner=new Simulator(path.join(ROOT,'out/engine/md/upstream'),FORMAT)){
 const field=readGzip(FIELD),pub=readGzip(PUBLIC);
 const priors=new Set([...field.rosters.map(([r])=>rosterKey(r)),...pub.top_sheets.map(t=>rosterKey(t.map(r=>r[0])))]);
 const seen=new Set(),coverage={};
 const legacy=JSON.parse(fs.readFileSync(LEGACY)),external=JSON.parse(fs.readFileSync(EXTERNAL));
 const priorSynthetic=legacy.rosters.map(r=>r.roster_key);
 const practice=owner.sim.Teams.import(JSON.parse(fs.readFileSync(PRACTICE)).paste);
 const excluded=new Set([...priorSynthetic,...external.games.flatMap(g=>g.roster_keys),rosterKey(practice)]);
 const dev=new Map(legacy.rosters.filter(r=>r.split==='development').map(r=>[r.id,JSON.stringify(r)]));
 const dex=owner.sim.Dex.mod('champions'),baseKey=team=>team.map(m=>owner.sim.toID(dex.species.get(m.species).baseSpecies)).sort();
 const previous=legacy.rosters.map(r=>baseKey(r.team));
 for(const row of panel.rosters) {
   const actual=rosterKey(row.team),legal=owner.team(row.team);
   if(row.roster_key!==actual||seen.has(actual)||priors.has(actual)||!legal.valid)throw Error(row.id+': '+legal.problems+' roster overlap or mismatch');
   if(row.split==='development'){
     if(JSON.stringify(row)!==dev.get(row.id))throw Error('Development row must be unchanged prior home: '+row.id);
   }else if(row.split==='holdout'){
     if(excluded.has(actual))throw Error('Prior practice, synthetic or external roster overlap: '+row.id);
     const composition=baseKey(row.team);
     if(previous.some(x=>composition.filter(m=>x.includes(m)).length>4))throw Error('Near-duplicate synthetic composition: '+row.id);
     previous.push(composition);
   }else throw Error('Unknown split');
   seen.add(actual);
   if(!/^[1-6]{4}$/.test(row.lead)||new Set(row.lead).size!==4||!/^[1-6]{4}$/.test(row.altLead)||new Set(row.altLead).size!==4)throw Error('Bad leads: '+row.id);
   coverage[row.archetype]??={development:0,holdout:0};
   coverage[row.archetype][row.split]++;
 }
 for(const [a,v] of Object.entries(coverage))if(v.development!==1||v.holdout!==2)throw Error('Insufficient split coverage: '+a);
 if(Object.keys(coverage).length!==11)throw Error('Missing archetype');
 if(JSON.stringify(panel.metadata.first_matched_blocks)!==JSON.stringify(FIRST_MATCHED_BLOCKS)||FIRST_MATCHED_BLOCKS.some(id=>!panel.rosters.some(r=>r.id===id&&r.split==='holdout')))throw Error('Preregistered block mismatch');
 if(panel.metadata.sources.legacy_sha256!==sha(fs.readFileSync(LEGACY))||panel.metadata.sources.external_sha256!==sha(fs.readFileSync(EXTERNAL)))throw Error('Prior panel changed');
 if(panel.metadata.sources.field_sha256!==sha(fs.readFileSync(FIELD))||panel.metadata.sources.public_sha256!==sha(fs.readFileSync(PUBLIC))||panel.metadata.sources.practice_sha256!==sha(fs.readFileSync(PRACTICE)))throw Error('Frozen source mismatch');
 return {sha256:sha(fs.readFileSync(FIXTURE)),rosters:panel.rosters.length,coverage};
}
function pairs(panel,split='holdout'){
 // All roster/seed/lead variants are fixed and shared across policy arms.
 return panel.rosters.filter(r=>r.split===split).flatMap(r=>panel.seeds.flatMap((seed,i)=>[false,true].map(swap=>({
  roster_id:r.id,archetype:r.archetype,split,roster:r.team,seed,swap,lead:i%2?r.altLead:r.lead,build:r.build
 }))));
}
if(require.main===module){
 if(process.argv[2]==='--generate'){
   if(fs.existsSync(FIXTURE))throw Error('Refusing to overwrite frozen panel; use a new version.');
   fs.writeFileSync(FIXTURE,JSON.stringify(generate(),null,2)+'\n');
 }
 console.log(JSON.stringify(verify(loadPanel()),null,2));
}
module.exports={generate,verify,loadPanel,pairs,FIXTURE,FIRST_MATCHED_BLOCKS};
