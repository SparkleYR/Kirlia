'use strict';
/* Offline, synthetic roster stress panel. No gameplay or policy output is
 * consulted during selection. Individual sets come from frozen public priors;
 * complete species combinations must be absent from those priors.
 */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {gunzipSync}=require('node:zlib');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const ROOT=path.resolve(__dirname,'..');
const FIXTURE=path.join(ROOT,'tests/fixtures/competitive/md-synthetic-v1.json');
const FIELD=path.join(ROOT,'src/python/kirlia/resources/md-field.json.gz');
const PUBLIC=path.join(ROOT,'src/python/kirlia/resources/md-opponent-evidence.json.gz');
const PRACTICE=path.join(ROOT,'src/python/kirlia/resources/md-practice.json');
const FORMAT='gen9championsvgc2026regmd';
const SIMREV='362d3972f02ecc7a1cf69de7d4415e37754202df';
const BASE='a3ee7d64d377d94a4fff1d94ed990c05056df3db';
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const readGzip=p=>JSON.parse(gunzipSync(fs.readFileSync(p)));
const rosterKey=xs=>xs.map(x=>typeof x==='string'?x:x.species).map(x=>x.toLowerCase().replace(/[^a-z0-9]/g,'')).sort().join('/');
/* Each template declares a core, never tournament results. + requires the
 * exact move/ability/item tag from the set signature. First roster in each
 * archetype is development; the next two are holdout. Locked before matches.
 */
const templates={
 'trick-room':[
  'farigiraf+trickroom torkoal kingambit primarina arcanine gliscor',
  'hatterene+trickroom indeedeef+followme armarouge rhyperior scrafty conkeldurr',
  'sinistcha+trickroom conkeldurr slowbro camerupt kingambit bellibolt'
 ],
 'tailwind':[
  'whimsicott+tailwind garchomp gyarados pawmot heatran milotic',
  'talonflame+tailwind dragapult gholdengo primarina krookodile scizor',
  'pelipper+tailwind regidrago kingambit porygonz venusaur lucario'
 ],
 'rain':[
  'pelipper+drizzle basculegion+swiftswim archaludon raichu toxicroak scizor',
  'politoed+drizzle beartic+swiftswim archaludon toxicroak gyarados raichu',
  'pelipper+drizzle basculegion+swiftswim palafin bellibolt chesnaught tsareena'
 ],
 'sun':[
  'torkoal+drought venusaur+chlorophyll armarouge primarina kingambit flygon',
  'charizard+charizarditey venusaur+chlorophyll volcarona farigiraf scrafty rhyperior',
  'torkoal+drought scovillain+chlorophyll leafeon scizor salamence swampert'
 ],
 'snow':[
  'ninetalesalola+snowwarning beartic+slushrush milotic baxcalibur kommoo arcanine',
  'abomasnow+snowwarning froslass+auroraveil mamoswine gyarados dragapult aegislash',
  'ninetalesalola+snowwarning froslass+blizzard glaceon corviknight regice scrafty'
 ],
 'commander':[
  'dondozo tatsugiri+commander arcanine gengar terrakion primarina',
  'dondozo tatsugiridroopy+commander gardevoir kingambit meowscarada gyarados',
  'dondozo tatsugiristretchy+commander annihilape rillaboom volcarona kleavor'
 ],
 'screens':[
  'grimmsnarl+lightscreen+reflect kommoo gholdengo swampert scizor raichu',
  'klefki+lightscreen+reflect kingambit gyarados baxcalibur chandelure chesnaught',
  'sableye+lightscreen+reflect annihilape salamence primarina garchomp garganacl'
 ],
 'setup':[
  'gholdengo+nastyplot maushold+followme kommoo+clangoroussoul gengar incineroar flygon',
  'kingambit+swordsdance sinistcha+ragepowder gyarados+dragondance garchomp umbreon pawmot',
  'volcarona+quiverdance indeedeef+followme scizor+swordsdance milotic tyranitar gardevoir'
 ],
 'priority':[
  'dragonite+extremespeed incineroar+fakeout primarina rillaboom+grassyglide terrakion gardevoir',
  'arcanine+extremespeed sneasler+fakeout kingambit+suckerpunch primarina porygonz gliscor',
  'raichu+fakeout scizor+bulletpunch basculegion+aquajet salamence kommoo armarouge'
 ],
 'redirection':[
  'maushold+followme annihilape+ragefist heatran meowscarada pelipper gardevoir',
  'indeedeef+followme armarouge+expandingforce gallade primarina tinkaton hydreigon',
  'sinistcha+ragepowder volcarona+quiverdance dragonite tyranitar lucario vaporeon'
 ],
 'defensive':[
  'milotic+recover corviknight+roost heatran vaporeon sableye gliscor',
  'garganacl+saltcure+recover umbreon sinistcha+strengthsap scrafty drampa slowking',
  'toxapex+recover blastoise+protect milotic+haze goodrahisui+bodypress arboliva trevenant'
 ]
};
function generate() {
 const owner=new Simulator(path.join(ROOT,'out/engine/md/upstream'),FORMAT);
 const dex=owner.sim.Dex.mod('champions'),field=readGzip(FIELD),pub=readGzip(PUBLIC);
 const priorKeys=new Set(field.rosters.map(([roster])=>rosterKey(roster)));
 const publicKeys=new Set(pub.top_sheets.map(rows=>rosterKey(rows.map(r=>r[0]))));
 const practice=owner.sim.Teams.import(JSON.parse(fs.readFileSync(PRACTICE)).paste);
 const seen=new Set([rosterKey(practice)]),rosters=[];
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
   if(seen.has(key)||priorKeys.has(key)||publicKeys.has(key))throw Error('Overlapping roster '+key);
   seen.add(key);
   rosters.push({id:archetype+'-'+(i+1),archetype,split:i===0?'development':'holdout',
     team,lead:'1234',altLead:'1256',roster_key:key,required_tags:specs,
     build:i===1?'bulky':'offensive-or-support',
     prior_overlap:{full_roster_in_field:false,full_roster_in_public:false,individual_sets_from_field:true}});
 }
 return {metadata:{schema:1,format:FORMAT,simulator_revision:SIMREV,baseline:BASE,
   provenance:'Synthetic novel sixes assembled without seeing outcomes from registered public-prior sets; not new human plays or proof of no overlap with private training data.',
   selection:'Fixed core templates and split before policy outcomes; deterministic frequency ranking + item clause + pinned validator.',
   sources:{field_sha256:sha(fs.readFileSync(FIELD)),public_sha256:sha(fs.readFileSync(PUBLIC)),practice_sha256:sha(fs.readFileSync(PRACTICE))}},
   seeds:[51521,51583,51607,51679],rosters};
}
function loadPanel(){return JSON.parse(fs.readFileSync(FIXTURE));}
function verify(panel,owner=new Simulator(path.join(ROOT,'out/engine/md/upstream'),FORMAT)){
 const field=readGzip(FIELD),pub=readGzip(PUBLIC);
 const priors=new Set([...field.rosters.map(([r])=>rosterKey(r)),...pub.top_sheets.map(t=>rosterKey(t.map(r=>r[0])))]);
 const seen=new Set(),coverage={};
 for(const row of panel.rosters) {
   const actual=rosterKey(row.team),legal=owner.team(row.team);
   if(row.roster_key!==actual||seen.has(actual)||priors.has(actual)||!legal.valid)throw Error(row.id+': '+legal.problems+' roster overlap or mismatch');
   seen.add(actual);
   if(!/^[1-6]{4}$/.test(row.lead)||new Set(row.lead).size!==4||!/^[1-6]{4}$/.test(row.altLead)||new Set(row.altLead).size!==4)throw Error('Bad leads: '+row.id);
   coverage[row.archetype]??={development:0,holdout:0};
   coverage[row.archetype][row.split]++;
 }
 for(const [a,v] of Object.entries(coverage))if(v.development<1||v.holdout<2)throw Error('Insufficient split coverage: '+a);
 if(Object.keys(coverage).length!==11)throw Error('Missing archetype');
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
module.exports={generate,verify,loadPanel,pairs,FIXTURE};
