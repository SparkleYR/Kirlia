'use strict';
// Check for build reuse across events. Include ALL complete source rows, even excluded
// registrations: conservative upper bound on overlaps with the accepted prior.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{sim}=require('../../tools/strategy_eval.cjs');
const id=sim.toID,sha=x=>createHash('sha256').update(x).digest('hex');
function signatures(mons){const codes=mons.map(m=>[id(m.species||m.id),id(m.ability),id(m.item),id(m.nature),...(m.moves||m.attacks||[]).map(id).sort()].join('/'));return {sets:codes,six:codes.map(s=>s.split('/')[0]).sort().join('|'),whole:[...codes].sort().join('|')};}
function review(prior,dir,files){
 const six=new Set(),whole=new Set(),sets=new Set();let teams=0;
 for(const [e,reg] of Object.entries(prior.events)){
  const b=fs.readFileSync(path.join(dir,e+'.json'));if(sha(b)!==reg.sha256)throw Error('standings changed');for(const row of JSON.parse(b)){
   if(!Array.isArray(row.decklist)||row.decklist.length!==6||row.decklist.some(m=>!m.id||!m.item||!m.nature||!m.ability||m.attacks?.length!==4))continue;
   const s=signatures(row.decklist);six.add(s.six);whole.add(s.whole);s.sets.forEach(x=>sets.add(x));teams++;
  }
 }
 const stage=new Map(),time=new Map();return {priorCompleteTeamsExamined:teams,events:25,rows:files.map((f,c)=>{
  const results=[];for(const a of JSON.parse(fs.readFileSync(f))){
   const s=signatures(a.team);results.push({event:a.event,place:a.place,priorSixSpecies:six.has(s.six),priorExactSixBuild:whole.has(s.whole),priorIndividualBuild:s.sets.filter(v=>sets.has(v)).length,otherPanelSix:stage.has(s.six),otherPanelExact:time.has(s.whole)});}
  for(const a of JSON.parse(fs.readFileSync(f))){const s=signatures(a.team);stage.set(s.six,1);time.set(s.whole,1);}return results;})};
}
if(require.main===module){const [pr,src,...files]=process.argv.slice(2);console.log(JSON.stringify(review(JSON.parse(fs.readFileSync(pr)),src,files),null,2));}
module.exports={signatures,review};
