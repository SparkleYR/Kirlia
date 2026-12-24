'use strict';
// Prospective development split before any outcome. The archive was previously
// examined; this is not external blind ladder evidence.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const A=require('../../tools/offline_arena.cjs'),prior=require('../meta_only/observed-sets.json'),raw=require('../meta_only/registration-teams.json');
const {build,six,id,sha}=require('./common.cjs');
const cutoff='2026-12-18';
const sets=t=>t.sets.map(x=>{const {species,item,ability,moves,nature,sp,formOnMega}=prior.species[x.family].sets[x.index];return {species,item,ability,moves:[...moves],nature,sp,formOnMega};});
function excluded(){const seen=new Set();
 function scan(x){
  if(Array.isArray(x)){if(x.length===6&&x.every(m=>typeof m==='object'&&m?.species&&typeof m.species==='string'))seen.add(six(x));else x.forEach(scan);}
  else if(x&&typeof x==='object'){if(Array.isArray(x.species)&&x.species.length===6&&x.species.every(s=>typeof s==='string'))seen.add(six(x.species));Object.values(x).forEach(scan);}
 }
 for(const f of fs.readdirSync('tests/fixtures/competitive').filter(f=>f.endsWith('.json'))){try{scan(JSON.parse(fs.readFileSync(path.join('tests/fixtures/competitive',f))));}catch{}}
 for(const f of ['research/shared_slate_holdout/panel.json','research/meta_validation/identity-only.json'])scan(JSON.parse(fs.readFileSync(f)));
 return seen;}
function run(){
 const owner=A.runtime(),dex=owner.sim.Dex.mod('champions'),priorHash=sha(fs.readFileSync(path.join(__dirname,'../meta_only/observed-sets.json')));
 if(raw.priorSha256!==priorHash)throw Error('Registration source mismatch');
 const rows=raw.teams.map(t=>({...t,rows:sets(t)})),old=excluded(),seenPlayers=new Set(),seenSix=new Set(),groups=[];
 const late=rows.filter(t=>prior.events[t.event].date>=cutoff&&t.placing>=1&&t.placing<=8&&!old.has(six(t.rows)));
 const criteria=[
  ['Commander',r=>r.some(m=>id(m.species)==='dondozo')&&r.some(m=>id(m.ability)==='commander')],
  ['Trick Room',r=>r.some(m=>m.moves.some(x=>id(x)==='trickroom'))],
  ['Rain',r=>r.some(m=>id(m.ability)==='drizzle')],
  ['Garchomp-Z offense',r=>r.some(m=>id(m.item)==='garchompitez')],
  ['Snow',r=>r.some(m=>id(m.item)==='froslassite'||id(m.ability)==='snowwarning')],
  ['Sun',r=>r.some(m=>id(m.item)==='charizarditey'||id(m.ability)==='drought')],
  ['Priority/terrain',r=>r.some(m=>id(m.ability)==='grassysurge')&&r.some(m=>m.moves.some(x=>id(x)==='fakeout'))],
  ['General',()=>true]
 ];
 for(const [tag,pred] of criteria){
  const r=late.filter(t=>pred(t.rows)&&!seenPlayers.has(t.playerKey)&&!seenSix.has(six(t.rows))&&groups.filter(g=>g.event===t.event).length<3).sort((a,b)=>a.placing-b.placing||sha(JSON.stringify(a.sets)).localeCompare(sha(JSON.stringify(b.sets))))[0];if(!r)continue;
  const ss=six(r.rows);seenPlayers.add(r.playerKey);seenSix.add(ss);
  const variants=[0,1,2].map(v=>A.team(owner,build(dex,r.rows,v)));
  groups.push({id:'group-'+(groups.length+1),tag,event:r.event,date:prior.events[r.event].date,placing:r.placing,playerKey:r.playerKey,species:r.rows.map(m=>m.species),variants});
 }
 if(groups.length<6)throw Error('At least six distinct groups required: '+JSON.stringify(groups.map(g=>g.tag)));
 // Include no holdout team, player, or same six in fitting hypotheses. Earlier
 // observed *individual sets* can overlap: real meta evidence is allowed.
 const train=rows.filter(t=>prior.events[t.event].date<cutoff&&!seenPlayers.has(t.playerKey)&&!seenSix.has(six(t.rows)));
 const data={schema:'preview-plan-development-v1',cutoff,priorHash,teams:train.map(r=>({event:r.event,sets:r.rows}))};
 const panel={schema:'preview-plan-panel-v1',cutoff,priorHash,oldKnownSixKeys:old.size,trainRows:train.length,lateEligible:late.length,selected:groups,split:'Time-forward development, grouped by exact unordered six and hashed provider player id, not independent external unseen benchmark. Registration sets and placements real; all unreported points imputed. No outcomes used.'};
 fs.mkdirSync(path.join(__dirname,'out'),{recursive:true});for(const [p,x] of [['training.json',data],['panel.json',panel]])fs.writeFileSync(path.join(__dirname,'out',p),JSON.stringify(x)+'\n',{flag:'wx'});
 console.log(JSON.stringify({...panel,selected:groups.map(({variants,...rest})=>rest)},null,2));
}
if(require.main===module)run();module.exports={build,six,id,sha};
