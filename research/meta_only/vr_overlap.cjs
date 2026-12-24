'use strict';
// Assess composition/build leakage, independent of whether events have different URLs.
const fs=require('node:fs'),path=require('node:path'),{hash,native}=require('./build_prior.cjs');
const {dex}=native(),p=require('./observed-sets.json'),r=require('./registration-teams.json');
const id=x=>dex.toID(x);const sigset=m=>[id(m.species||m.id),id(m.ability),id(m.item),id(m.nature),...(m.moves||m.attacks).map(id).sort()].join('/');
const sig=t=>t.map(sigset).sort().join('|');const six=t=>t.map(m=>id(m.species||m.id)).sort().join('|');
const norm=t=>String(t).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
function build(sourceDir,vrRows,vrNames={}){
 const accepted=new Map(),raw=new Map();
 const add=(map,k,x)=>{if(!map.has(k))map.set(k,[]);map.get(k).push(x);};
 for(const t of r.teams){const team=t.sets.map(({family,index})=>p.species[family].sets[index]);add(accepted,sig(team),{event:t.event,playerKey:t.playerKey});}
 for(const [event,e] of Object.entries(p.events)){
  const b=fs.readFileSync(path.join(sourceDir,event+'.json'));
  if(hash(b)!==e.sha256)throw Error('standings changed');
  for(const row of JSON.parse(b)){
   if(!Array.isArray(row.decklist)||row.decklist.length!==6||row.decklist.some(m=>!m.id||!m.ability||!m.item||!m.nature||m.attacks?.length!==4))continue;
   add(raw,sig(row.decklist),{event,playerKey:hash('kirlia/limitless-account/v1/'+String(row.player).toLowerCase()).slice(0,32),norms:[norm(row.player),norm(row.name)]});
  }
 }
 return {schema:'kirlia.vr-registration-overlap.v1',priorSha256:r.priorSha256,scope:'Exact unordered six joint species,item,ability,nature,four moves; no spreads. Organizer account display name agreement is suggestive, not a verified identity. VR event URLs excluded from model; account and team repetition not ruled out.',rows:vrRows.map(q=>{
  const k=sig(q.team), hits=raw.get(k)||[], a=accepted.get(k)||[], date=q.event==='vr-dec26'?'2026-12-12':'2026-12-19';
  const names=hits.filter(h=>vrNames[q.paste]&&norm(vrNames[q.paste])&&h.norms.includes(norm(vrNames[q.paste])));
  return {event:q.event,place:q.place,paste:'https://www.vrpastes.com/'+q.paste,date,sha256:hash(k),
   priorRawMatches:hits.length,priorAcceptedMatches:a.length,sameDisplayOrAccountKey:names.length,
   matches:[...new Set(hits.map(h=>h.event))].sort().map(event=>({event,date:p.events[event].date,raw:hits.filter(h=>h.event===event).length,accepted:a.filter(h=>h.event===event).length,displayOrAccountNameMatches:names.filter(h=>h.event===event).length}))};
 })};
}
if(require.main===module){const [srcDir,names,...files]=process.argv.slice(2);console.log(JSON.stringify(build(srcDir,files.flatMap(f=>JSON.parse(fs.readFileSync(f))),JSON.parse(fs.readFileSync(names))),null,2));}
module.exports={build};
