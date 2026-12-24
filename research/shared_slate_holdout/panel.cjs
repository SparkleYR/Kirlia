'use strict';
// Registration-only selection. Does not simulate a battle or inspect outcomes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {owner,sim}=require('../../tools/strategy_eval.cjs'),{fill}=require('../../tools/tournament_panel.cjs'),{prior,diagnosticNear,familySix,overlap,teamTags,orders}=require('../../tools/progress_holdout_panel.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),json=p=>JSON.parse(fs.readFileSync(p)),base='https://play.limitlesstcg.com/tournament/',dex=sim.Dex.mod('champions'),id=sim.toID;
const six=t=>t.map(m=>id(dex.species.get(m.species).baseSpecies||m.species)).sort();
function fours(fam){const a=[];for(let i=0;i<6;i++)for(let j=i+1;j<6;j++)a.push(fam.filter((_,k)=>k!==i&&k!==j).sort().join('/'));return a;}
const lockedPrior=()=>{const hist=prior(),docSix=new Set(),addedEvents=new Set();for(const name of fs.readdirSync('docs').filter(x=>/\.(md|json)$/.test(x))){const s=fs.readFileSync('docs/'+name,'utf8');for(const [,k] of s.matchAll(/"([a-z0-9]+(?:\/[a-z0-9]+){5})"/g))if(k.split('/').every(x=>dex.species.get(x).exists))docSix.add(k);
for(const [,eid] of s.matchAll(/(?:\/tournament\/|\/tournaments\/|["`])([a-f0-9]{24})(?![a-z0-9])/g))addedEvents.add(eid);}
 for(const k of docSix)hist.families.push(familySix(k));
 for(const x of [...require('../../tests/fixtures/competitive/md-progress-holdout-v1.json').registrations,...require('../oracle_v2/panel.json').rosters]) {hist.families.push(x.family?x.family.split('/'):six(x.team));hist.events.add(x.event);hist.slugs.add(x.source.split('/').at(-2));}
 for(const id of [...addedEvents,'6b1d054ad3a8bbad63667e92','6ac969448a8383117e3e816c','6b24196dd3a8bbad6366bf15'])hist.events.add(id);
 return hist;};
function frame(dir){const hist=lockedPrior(),all=json(path.join(dir,'index.json'));return all.events.filter(r=>!hist.events.has(r.id)&&!/monotype|randomizer|random team|draft|gimmick|roulette|1v1|singles|monotype|gifted|little cup|metronome/i.test(r.name)).slice(0,28);}
function panel(dir,teacherFile){const h=lockedPrior(),teacher=json(teacherFile),old4=new Set(teacher.groups.flatMap(g=>g.teams.flatMap(t=>fours(six(t))))),picked4=new Set();const chosen=[],sources=[];
 const seenOrg=new Map(),sequence=frame(dir).map(e=>{const n=seenOrg.get(e.organizer)||0;seenOrg.set(e.organizer,n+1);return {...e,series_index:n}}).sort((a,b)=>a.series_index-b.series_index||b.players-a.players||a.id.localeCompare(b.id));
 for(const e of sequence){
 const url=base+e.id,raw=fs.readFileSync(path.join(dir,e.id+'.json')),details=fs.readFileSync(path.join(dir,e.id+'.details.html'));const text=details.toString().normalize('NFKC').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 const explicit=/\b(?:Reg(?:ulation)?(?: Set)?\.?\s+)?M[- /–]?D\b/i.test(text.replace(/\bMD\b/g,''))||/\bReg(?:ulation)?(?: Set)?\.? MD\b/i.test(text);const standings=JSON.parse(raw);const restriction=/special restrictions|restricted.{0,25}max per team|themed cup|Off Meta Fight Club #(14|15)\b/i.test(text);
 const meta={event:e.id,title:e.name,organizer:e.organizer,entrants:standings.length,index_players:e.players,date:e.date,details:url+'/details',standings:url+'/standings',source_sha256:sha(raw),details_sha256:sha(details),explicit_md:explicit,special_restriction:restriction,top8:0,complete:0,eligible:0};sources.push(meta);
 if(!explicit||restriction||standings.length<16)continue;
 for(const q of standings.filter(r=>r.placing>=1&&r.placing<=8).sort((a,b)=>a.placing-b.placing||String(a.player).localeCompare(b.player))){
 meta.top8++;if(q.decklist?.length!==6)continue;let team;try{team=q.decklist.map(fill);}catch{continue;}meta.complete++;
 const fam=six(team),four=fours(fam),slug=q.player.toLowerCase();
 if(h.exact.has(team.map(q=>id(q.species)).sort().join('/'))||diagnosticNear(fam)||h.slugs.has(slug)||h.families.some(f=>overlap(fam,f)>=5)||four.some(k=>old4.has(k)||picked4.has(k))||!owner.team(team).valid)continue;
 meta.eligible++;if(chosen.length>=12||chosen.some(r=>r.event===e.id))continue;
 const tags=teamTags(team);chosen.push({id:'event-'+String(chosen.length+1).padStart(2,'0'),event:e.id,title:e.name,organizer:e.organizer,entrants:standings.length,place:q.placing,source:url+'/player/'+q.player+'/teamlist',tags:Object.keys(tags).filter(k=>tags[k]),family:fam.join('/'),brings:orders({team,tags}),team});h.slugs.add(slug);four.forEach(k=>picked4.add(k));}
 }
 if(chosen.length<6)throw Error('Fewer than six disjoint event registrations');
 return {schema:'shared-slate-tourney-seal-1',format:owner.format().id,teacher_manifest_sha256:sha(fs.readFileSync(teacherFile)),teacher_fours:old4.size,index_pages:json(path.join(dir,'index.json')).pages,imputation:'Species, moves, ability, item and nature from each published registration; unknown stat investment imputed transparently (32/32/2); no assertion of original IV, gender or spread; simulator uses format defaults.',sources,rosters:chosen};}
if(require.main===module){const [op,dir,man,dest]=process.argv.slice(2);if(op==='frame')console.log(JSON.stringify(frame(dir).map(e=>e.id)));else if(op==='build'){fs.writeFileSync(dest,JSON.stringify(panel(dir,man),null,2)+'\n',{flag:'wx'});}else throw Error('frame DIR | build DIR TEACHER_MANIFEST DEST');}
module.exports={frame,panel,six,fours,lockedPrior};
