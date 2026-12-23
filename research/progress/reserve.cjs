'use strict';
// Untouched reserve: registrations only, no evaluator, benchmark or scores.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),z=require('node:zlib');
const {sim,owner}=require('../../tools/strategy_eval.cjs'),{fill}=require('../../tools/tournament_panel.cjs');
const {diagnosticNear,prior,familySix,overlap,teamTags,orders}=require('../../tools/progress_holdout_panel.cjs');
const events=[
 ['6b1d054ad3a8bbad63667e92','Friday Fight Night 86','used in December 20 spread/cores study'],
 ['6ac969448a8383117e3e816c','Crown Fight #95','used in December 20 spread/cores study'],
 ['6b1742a910f9412be58b8333','Power Creep Championship'],
 ['6aeb39a8e94eae0f947470ff','London Corviknights weekly'],
 ['6b232b570b0fde77631dfa92','Chadweezy95 M-D episode 46']];
const root=path.join(__dirname,'../..'),id=sim.toID,sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function reserve(dir){
 const dex=sim.Dex.mod('champions'),hist=prior(),p=require('../../tests/fixtures/competitive/md-progress-holdout-v1.json'),all=new Set();for(const r of p.registrations){hist.families.push(r.family.split('/'));hist.slugs.add(r.source.split('/').at(-2));}
 const base=path.join(root,'docs');
 for(const f of fs.readdirSync(base).filter(x=>x.endsWith('.json')))for(const [,s] of fs.readFileSync(path.join(base,f),'utf8').matchAll(/"([a-z0-9]+(?:\/[a-z0-9]+){5})"/g))if(s.split('/').every(x=>dex.species.get(x).exists))all.add(s);
 for(const k of all)hist.families.push(familySix(k));
 const pool=[],sources=[];
 for(const [eid,title,suppliedExclusion] of events){
  const json=fs.readFileSync(path.join(dir,eid+'.json')),html=fs.readFileSync(path.join(dir,eid+'.details.html')),standings=JSON.parse(json),excluded=suppliedExclusion||(!/\bM[-/– ]D\b/i.test(html.toString().normalize('NFKC').replace(/<[^>]+>/g,' '))?'M-D unverified':null);
  sources.push({event:eid,title,excluded,players:standings.length,source_sha256:sha(json),details_sha256:sha(html),details:'https://play.limitlesstcg.com/tournament/'+eid+'/details'});
  if(excluded||hist.events.has(eid)||standings.length<50)continue;
  for(const r of standings.filter(x=>x.placing>0&&x.placing<=16&&x.decklist?.length===6)){
   let team;try{team=r.decklist.map(fill)}catch{continue;}
   const six=team.map(x=>id(x.species)).sort().join('/'),fam=familySix(six),tags=teamTags(team);
   if(hist.exact.has(six)||diagnosticNear(fam)||hist.slugs.has(r.player.toLowerCase())||hist.families.some(f=>overlap(fam,f)>=5)||new sim.TeamValidator(owner.format().id).validateTeam(structuredClone(team))?.length)continue;
   pool.push({team,fam,event:eid,title,place:r.placing,entrants:standings.length,player:r.player,tags});
  }
 }
 const chosen=[],groups=['commander','snow','commander','snow'];pool.sort((a,b)=>a.place-b.place||a.event.localeCompare(b.event)||a.player.localeCompare(b.player));
 for(const tag of groups){
  const can=pool.filter(r=>r.tags[tag]&&!chosen.some(s=>s.player===r.player||overlap(s.fam,r.fam)>=5));
  const best=can.find(r=>!chosen.some(s=>s.event===r.event&&s.tags[tag]))||can[0];if(best)chosen.push({...best,requested:tag});
 }
 return {sources,historical_doc_sixes:all.size,primary_sha:p.sha256,policy:'No battles; first two separately qualifying Commander and snow rosters by published top-16 place across >=50-player events; prefer different event per focus. Exclude earlier events, unrevealed complete sets, exact priors, known earlier player slugs or >=5 species near neighbours across prior releases, supplied diagnostic teams, 172 archived sixes and fresh primary. No quota relaxation.',rosters:chosen.map((r,k)=>({id:'protected-'+(k+1),requested:r.requested,event:r.event,title:r.title,place:r.place,entrants:r.entrants,source:'https://play.limitlesstcg.com/tournament/'+r.event+'/player/'+r.player+'/teamlist',tags:Object.keys(r.tags).filter(x=>r.tags[x]),team:r.team,brings:orders(r)}))};
}
if(require.main===module){const v=reserve(process.argv[2]);const dest=process.argv[3];fs.writeFileSync(dest,z.gzipSync(JSON.stringify(v,null,2)+'\n'),{flag:'wx'});console.log(v.rosters.map(({id,requested,place,entrants})=>({id,requested,place,entrants})));}module.exports={reserve};
