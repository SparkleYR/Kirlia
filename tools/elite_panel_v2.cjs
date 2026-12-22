'use strict';
// Organizer-verified M-D registrations. Never ship raw sheets; conserve provider requests.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{fill,sources}=require('./tournament_panel.cjs');
const {owner,sim}=require('./strategy_eval.cjs'),fmt=owner.format().id,root=path.resolve(__dirname,'..');
const fixtures=path.join(root,'tests/fixtures/competitive'),read=f=>JSON.parse(fs.readFileSync(f)),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const events=[
 ['chateau','6b1a489c10f9412be58b9b99','Champions League VGC December','2026-12-19'],
 ['school','6b1ff595d3a8bbad63669793','VGC Trainer School M/D #3','2026-12-20'],
 ['chad','6b276a26d5f70d6bd1a1cce5','Chadweezy95 Reg M-D','2026-12-20'],
 ['sunday','6b20ed5e0b0fde77631de98b','Sunday Showdown #10','2026-12-20'],
 ['maddo','6af9f938b2fccaf0272d3610',"Maddo's Cup #14",'2026-12-12']];
const base='https://play.limitlesstcg.com/tournament/';
function build(dir){
 const previous=['md-tournament-provenance-v1.json','md-tournament-provenance-secondary-v1.json'].flatMap(f=>read(path.join(fixtures,f)).rosters.map(r=>r.roster));
 const {pool,field,publicSheets}=sources(),prior=new Set(previous),rosters=[],audit=[],signatures=new Set();
 for(const [s,rows] of Object.entries(field.sheets))for(const [set] of rows)signatures.add([s,...set].join('/'));
 for(const team of publicSheets.top_sheets)for(const set of team)signatures.add(set.join('/'));
 for(const [id,e,title,date] of events){
  if(rosters.length===4)break;
  if(publicSheets.event_ids.includes(e))throw Error('Prior event: '+e);
  const raw=fs.readFileSync(path.join(dir,e+'.json')),standings=JSON.parse(raw),skipped=[];
  const group={id,event:e,title,date,entrants:standings.length,source:base+e+'/details',standings:base+e+'/standings',source_sha256:hash(raw),skipped};audit.push(group);
  for(const r of standings.filter(r=>r.placing>0&&r.placing<=8).sort((a,b)=>a.placing-b.placing||a.player.localeCompare(b.player))){
   if(r.decklist?.length!==6){skipped.push([r.placing,'incomplete']);continue;}
   let team;
   try{team=r.decklist.map(fill)}catch(_){skipped.push([r.placing,'incomplete']);continue;}
   const k=team.map(m=>sim.toID(m.species)).sort().join('/'),sp=k.split('/'),hits=Object.keys(pool).filter(p=>pool[p].has(k));
   if(hits.length){skipped.push([r.placing,hits.join('+')]);continue;}
   if([...prior].some(p=>p.split('/').filter(m=>sp.includes(m)).length>4)){skipped.push([r.placing,'near-duplicate (5+ of 6)']);continue;}
   const errors=new sim.TeamValidator(fmt).validateTeam(structuredClone(team));if(errors?.length){skipped.push([r.placing,'native rejection']);continue;}
   prior.add(k);rosters.push({id,lead:'1234',team});Object.assign(group,{place:r.placing,sheet:base+e+'/player/'+r.player+'/teamlist',registration:k,
    known_individual_sets:team.filter(m=>signatures.has([m.species,m.ability,m.item,m.nature,...m.moves.map(sim.toID).sort()].map(sim.toID).join('/'))).length});break;
  }
 }
 if(rosters.length!==4)throw Error('Four distinct qualifying top-8s required');
 const panel={schema:2,format:fmt,rosters};
 return {panel,audit,sha256:hash(JSON.stringify(panel,null,2)+'\n')};
}
if(require.main===module){
 const {panel,audit,sha256}=build(path.join(root,'out/elite-sources')),sealed=read(path.join(fixtures,'md-elite-panel-v2.json'));
 if(sha256!==sealed.sha256||JSON.stringify(audit.map(e=>[e.id,e.place,e.sheet]))!==JSON.stringify(sealed.events.map(e=>[e.id,e.place,e.sheet])))throw Error('Changed normalized public registrations; cannot reproduce cohort');
 fs.writeFileSync(path.join(root,'out/elite-panel-v2.json'),JSON.stringify(panel,null,2)+'\n');console.log(sha256);
}
module.exports={build,events};
