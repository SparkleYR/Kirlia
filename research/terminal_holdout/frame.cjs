'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {lockedPrior,six,fours}=require('../shared_slate_holdout/panel.cjs');
const {owner}=require('../../tools/strategy_eval.cjs'),{fill}=require('../../tools/tournament_panel.cjs');
const p=require('../meta_only/observed-sets.json'),rt=require('../meta_only/registration-teams.json'),vr=require('../meta_validation/identity-only.json');
const sha=x=>createHash('sha256').update(x).digest('hex'),json=x=>JSON.parse(fs.readFileSync(x));
const lock=require('./source-lock.json');
const check=(file,expected)=>{if(sha(fs.readFileSync(file))!==expected)throw Error('frozen public source changed: '+path.basename(file));};
const artifactIds=()=>new Set([...lockedPrior().events,...Object.keys(p.events),...require('../shared_slate_holdout/panel.json').sources.map(e=>e.event)]);
const filter=/monotype|randomizer|random team|gifted|draft|gimmick|roulette|1v1|singles|little cup|metronome|1 restricted|same type/i;
function frame(dir){check(path.join(dir,'index.json'),lock.sourceSha256['index.json']);const blocked=artifactIds();return json(path.join(dir,'index.json')).events.filter(x=>x.date.slice(0,10)>='2026-12-14'&&x.date.slice(0,10)<='2026-12-23'&&!blocked.has(x.id)&&!filter.test(x.name)).sort((a,b)=>b.players-a.players||a.id.localeCompare(b.id));}
function prepare(dir,dev){
 check(dev,lock.devPanelRawSHA);check(path.join(__dirname,'../meta_only/registration-teams.json'),lock.frozenTrainRows);
 const h=lockedPrior();const oldEvents=artifactIds(),oldPlayers=new Set(rt.teams.map(r=>r.playerKey)),teams=rt.teams.map(r=>r.sets.map(q=>p.species[q.family].sets[q.index])),exact=new Set(h.exact),old4=new Set(),priorSix=new Set(),usedAccounts=new Set(),usedOrg=new Set(),selected=[],letIn=[],rejected={},eventFailures=[];
 const account=slug=>sha('kirlia/limitless-account/v1/'+String(slug).toLowerCase()).slice(0,32);
 const block=a=>{priorSix.add(a.join('/'));fours(a).forEach(f=>old4.add(f));};
 for(const t of teams)block(six(t));h.families.forEach(block);
 vr.flat().forEach(r=>block(six(r.species.map(species=>({species})))));for(const r of require('../shared_slate_holdout/panel.json').rosters){block(six(r.team));oldPlayers.add(account(r.source.split('/').at(-2)));}
 const dv=json(dev);for(const t of dv.rosters){oldEvents.add(t.event);block(six(t.team));}
 for(const t of require('../oracle_v2/panel.json').rosters)block(six(t.team));
 const reasons=k=>rejected[k]=(rejected[k]||0)+1;
 for(const e of frame(dir)){
   const raw=path.join(dir,e.id+'.json'),detailPath=path.join(dir,e.id+'.details.html');if(!fs.existsSync(raw)||!fs.existsSync(detailPath)){eventFailures.push({event:e.id,reason:'no pinned source'});continue;}
   check(raw,lock.sourceSha256[path.basename(raw)]);check(detailPath,lock.sourceSha256[path.basename(detailPath)]);
   const d=fs.readFileSync(detailPath,'utf8').normalize('NFKC').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
   if(/banlist|under.?dog cup/i.test(e.name)||!/\bM\s*[-–—/]\s*D\b/i.test(d)||/special restrictions|restricted.{0,25}max per team|themed cup|Off Meta Fight Club #(14|15)\b/i.test(d)){eventFailures.push({event:e.id,reason:'cannot confirm unrestricted M-D'});continue;}
   const entries=json(raw);if(entries.length<16||oldEvents.has(e.id))continue;
   const found=entries.filter(r=>r.placing>=1&&r.placing<=8).sort((a,b)=>a.placing-b.placing||sha('kirlia-race-held-v1/'+a.player).localeCompare(sha('kirlia-race-held-v1/'+b.player)));
   for(const r of found){
     if(r.decklist?.length!==6){reasons('no six');continue;}let t;try{t=r.decklist.map(fill);}catch{reasons('missing set');continue;}
     const k=account(r.player),nm=six(t),f=fours(nm);if(priorSix.has(nm.join('/'))||exact.has(nm.join('/'))){reasons('familiar six');continue;}
     if(oldPlayers.has(k)||h.slugs.has(String(r.player).toLowerCase())){reasons('familiar provider account');continue;}
     if(f.some(k=>old4.has(k))){reasons('familiar four');continue;}
     if(!owner.team(t).valid){reasons('not native legal');continue;}
     letIn.push({event:e.id,place:r.placing});if(usedOrg.has(e.organizer)||usedAccounts.has(k))continue;
     selected.push({event:e.id,date:e.date,place:r.placing,organizer:e.organizer,entrants:entries.length,source:sha(fs.readFileSync(raw)),details:sha(fs.readFileSync(detailPath)),account:k,identity:nm,team:t});usedOrg.add(e.organizer);usedAccounts.add(k);block(nm);break;
   }
 }
 return {sourceFrameEvents:frame(dir).length,populationPrior:p.acceptedTeams,eligible:letIn.length,rejected,eventFailures,selected,boardReady:selected.length>=12,gamePanelReady:selected.length>=24};
}
if(require.main===module){const [op,d,dev]=process.argv.slice(2);if(op==='frame')console.log(JSON.stringify(frame(d).map(e=>e.id)));else if(op==='prepare')console.log(JSON.stringify(prepare(d,dev),null,2));else throw Error('frame|prepare');}
module.exports={frame,prepare};
