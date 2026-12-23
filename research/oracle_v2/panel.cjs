'use strict';
// Selection uses registrations, historian filters, and legality only. No gameplay.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),z=require('node:zlib');
const {sim,owner}=require('../../tools/strategy_eval.cjs'),{fill}=require('../../tools/tournament_panel.cjs');
const {prior,diagnosticNear,familySix,overlap,orders,teamTags}=require('../../tools/progress_holdout_panel.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),decompress=f=>JSON.parse(z.gunzipSync(fs.readFileSync(f))),sort=(a,b)=>a<b?-1:a>b?1:0;
const events={'6b1bd7b2d3a8bbad636670ab':'Matcha Bye Bye 2026','6b14d31775e96b8a5f6205fe':'Raichu Rivalry','6b1ef825d3a8bbad63669022':'VGC Indigo League #11','6b258673d5f70d6bd1a1b6f5':'Texas Throwdown #5','6b29a18c5f0cd3586df6093c':'Pomelo Late Night Practice','6b18311f13afd1a674546c75':'DMV Open 4','6b264090d5f70d6bd1a1c112':'Outlanders Trainers Camp #4'};
function panel(dir){
 const old=prior(),dex=sim.Dex.mod('champions'),sixes=new Set(),meta=require('../../tests/fixtures/competitive/md-progress-holdout-v1.json');
 for(const f of fs.readdirSync('docs').filter(x=>x.endsWith('.json')))for(const [,s] of fs.readFileSync('docs/'+f,'utf8').matchAll(/"([a-z0-9]+(?:\/[a-z0-9]+){5})"/g))if(s.split('/').every(x=>dex.species.get(x).exists))sixes.add(s);
 for(const six of sixes)old.families.push(familySix(six));
 for(const r of meta.registrations){old.families.push(r.family.split('/'));old.slugs.add(r.source.split('/').at(-2));old.events.add(r.event);}
 const pid='research/progress/untested-reserve.json.gz',p=decompress(pid),seen=new Set();
 const fam=r=>familySix(r.team.map(m=>sim.toID(m.species)).sort().join('/'));
 const valid=r=>!new sim.TeamValidator(owner.format().id).validateTeam(structuredClone(r.team))?.length&&!diagnosticNear(fam(r))&&!old.exact.has(r.team.map(m=>sim.toID(m.species)).sort().join('/'))&&!old.families.some(v=>overlap(v,fam(r))>=5)&&!old.slugs.has(r.source.split('/').at(-2).toLowerCase());
 function accept(r){if(!valid(r))throw Error('Disjointness/legality guard: '+r.id);old.families.push(fam(r));old.slugs.add(r.source.split('/').at(-2).toLowerCase());seen.add(r.event);return r;}
 const rosters=p.rosters.map(r=>accept({...r,cohort:'untested prior reserve'}));
 const sources=p.sources.filter(s=>seen.has(s.event));
 const raw=Object.entries(events).map(([event,title])=>{const data=fs.readFileSync(path.join(dir,event+'.json')),html=fs.readFileSync(path.join(dir,event+'.details.html'));return {event,title,rows:JSON.parse(data),format:/\bM[-/– ]D\b/i.test(html.toString().normalize('NFKC').replace(/<[^>]+>/g,' ')),details_sha256:sha(html),source_sha256:sha(data)}});
 raw.sort((a,b)=>b.rows.length-a.rows.length||sort(a.event,b.event));
 for(const x of raw){const {event,title,rows,format,source_sha256,details_sha256}=x;
   if(old.events.has(event)||seen.has(event))throw Error('Previously used/duplicate source event');
   let eligible=0,chosen=null;
   for(const q of rows.filter(q=>q.placing>0&&q.placing<=8&&q.decklist?.length===6).sort((a,b)=>a.placing-b.placing||sort(a.player,b.player))){
     let team;try{team=q.decklist.map(fill)}catch{continue;}
     const tags=teamTags(team),r={event,title,place:q.placing,entrants:rows.length,source:'https://play.limitlesstcg.com/tournament/'+event+'/player/'+q.player+'/teamlist',tags:Object.keys(tags).filter(k=>tags[k]),team,brings:orders({team,tags}),cohort:'new public registration'};
     if(!valid(r))continue;eligible++;if(!chosen)chosen=r;
   }
   let added=false;
   if(rosters.length<8&&rows.length>=20&&format&&chosen){rosters.push(accept({id:'fresh-'+(rosters.length-3),...chosen}));added=true;}
   sources.push({event,title,format,entries:rows.length,details:'https://play.limitlesstcg.com/tournament/'+event+'/details',standings:'https://play.limitlesstcg.com/tournament/'+event+'/standings',source_sha256,details_sha256,eligible_top8:eligible,selected:added});
 }
 if(rosters.length!==8||seen.size!==6)throw Error('Insufficient disjoint events');
 return {format:owner.format().id,schema:1,imputation:'Published species, nature, item, ability and four moves; spreads were not confirmed. Deterministic 32/32/2 Champions stat points via tools/tournament_panel.cjs fill; level 50. IV/gender/type defaults as native simulator interprets when absent. All eight whole teams independently validated under pinned M-D.',prior_panel_sha256:meta.sha256,prior_reserve_sha256:sha(fs.readFileSync(pid)),historical_doc_sixes:sixes.size,sources,rosters};
}
if(require.main===module)fs.writeFileSync(process.argv[3],JSON.stringify(panel(process.argv[2]),null,2)+'\n',{flag:'wx'});module.exports={panel};
