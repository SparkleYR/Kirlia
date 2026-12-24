'use strict';
// Source metadata audit only. No game outcomes, training labels, or policy execution.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const {native,readSet}=require('../meta_only/build_prior.cjs'),{dex,validator}=native();
const root=path.resolve(__dirname,'../..'),here=__dirname,F=require('./freeze.json'),P=require('../meta_only/observed-sets.json'),R=require('../meta_only/registration-teams.json');
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const account=x=>sha('kirlia/limitless-account/v1/'+String(x).toLowerCase()).slice(0,32);
const showdownName=x=>sha('kirlia-meta-trajectory-account/v1/'+String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'')).slice(0,32);
const CURRENT='7aa073fb2e466ad984fa24619312f87e42543a46';
const priorTeam=r=>r.sets.map(x=>P.species[x.family].sets[x.index]);
function six(xs){
 if(typeof xs==='string')xs=xs.split(/[|/]/);
 if(!Array.isArray(xs)||xs.length!==6)return null;
 const ds=xs.map(m=>dex.species.get(typeof m==='string'?m:m?.species??m?.slug??m?.name??''));
 if(!ds.every(x=>x.exists))return null;
 const keys=ds.map(x=>dex.toID(x.baseSpecies));
 return new Set(keys).size===6?keys.sort().join('|'):null;
}
function pin(file,wanted){
 const b=fs.readFileSync(file);if(sha(b)!==wanted)throw Error('pinned bytes changed: '+path.basename(file));return b;
}
function newExclusions(){return {baseSix:new Set(),accounts:new Set(),events:new Set(),eventPlaces:new Map(),standingsHashes:new Map(),showdownKeys:new Set()};}
function addSix(E,x){const k=six(x);if(k)E.baseSix.add(k);}
const eventId=x=>typeof x==='string'&&/^[0-9a-f]{24}$/.test(x);
function rememberHash(E,event,x){if(eventId(event)&&typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)){if(!E.standingsHashes.has(event))E.standingsHashes.set(event,new Set());E.standingsHashes.get(event).add(x);}}
function walk(E,node){
 if(Array.isArray(node)){
  addSix(E,node);
  for(const x of node)walk(E,x);
 } else if(node&&typeof node==='object'){
  for(const k of ['six','family_six','species_six','registration','family','roster','roster_key','baseSix'])if(typeof node[k]==='string')addSix(E,node[k]);
  for(const k of ['playerKey'])if(/^[0-9a-f]{32}$/.test(node[k]??''))E.accounts.add(node[k]);
  if(eventId(node.event)){
   E.events.add(node.event);const p=node.place??node.placing??node.public_placing;
   if(Number.isInteger(p)&&p>0)E.eventPlaces.set(node.event+'/'+p,{event:node.event,placing:p});
   for(const k of ['source_sha256','source_sha','sha256'])rememberHash(E,node.event,node[k]);
  }
  if(Array.isArray(node.roster_keys))for(const k of node.roster_keys)addSix(E,k);
  if(Array.isArray(node.playerKeys))for(const k of node.playerKeys)if(/^[0-9a-f]{32}$/.test(k))E.showdownKeys.add(k);
  // Source-only manifests passed explicitly; never walk outcome/label files.
  for(const [k,x] of Object.entries(node)){
   if(['winner','outcomes','record','label','results','summary','verifiedOutcomes','gamesWon'].includes(k))continue;
   walk(E,x);
  }
 }
}
function buildExclusions({teacher,lab,early,legacyCaches}){
 const E=newExclusions(),panels=[];
 if(R.priorSha256!==sha(fs.readFileSync(path.join(root,'research/meta_only/observed-sets.json'))))throw Error('wrong prior');
 for(const t of R.teams){E.accounts.add(t.playerKey);addSix(E,priorTeam(t));E.events.add(t.event);}
 for(const [id,x] of Object.entries(P.events))rememberHash(E,id,x.sha256);
 const priorAccountKeys=E.accounts.size,priorBaseSixes=E.baseSix.size;
 const load=(p,label)=>{
  const b=fs.readFileSync(p),obj=JSON.parse(b);walk(E,obj);
  if(Array.isArray(obj)&&label.endsWith('/exclusions.json'))for(const x of obj)addSix(E,x);
  panels.push({label,sha256:sha(b)});
 };
 const past=[
 'research/shared_slate_holdout/panel.json','research/shared_slate_v2/manifest.json','research/teacher-transfer-v1/manifest.json','research/oracle_v2/panel.json',
 'research/backline_audit/panel.json','research/early_forks/panel.json','research/fast_expectation/panel.json','research/outer_replacement/panel.json',
 'research/preview_breadth/panel.json','research/preview_plan_race/evidence/panel.json','research/preview_terminal_dag/panel.json','research/public_expectation/panel.json',
 'research/replacement_lab/panel.json','research/replacement_lab/synthetic-panel.json','research/replacement_lab/exclusions.json','research/simulator_throughput/panel.json',
 'research/terminal_race/panel.json','research/terminal_holdout/source-lock.json','research/meta_validation/identity-only.json',
 'tests/fixtures/competitive/md-tournament-provenance-v1.json','tests/fixtures/competitive/md-tournament-provenance-secondary-v1.json',
 'tests/fixtures/competitive/md-tournament-preview-public-v1.json','tests/fixtures/competitive/md-robust-preview-public-v1.json',
 'tests/fixtures/competitive/md-synthetic-v1.json','tests/fixtures/competitive/md-clock-holdout-v1.json','tests/fixtures/competitive/md-external-smoke-20261222.json',
 'tests/fixtures/competitive/md-progress-holdout-v1.json','tests/fixtures/competitive/md-recovery-panel-v1.json','tests/fixtures/competitive/md-elite-panel-v2.json',
 'tests/fixtures/competitive/md-ladder-frame-v3.json','tests/fixtures/competitive/md-ladder-draw-v3.json'];
 for(const rel of past)load(path.join(teacher,rel),'teacher/'+rel);
 // Current additional seals, not performance evidence.
 load(path.join(lab,'research/preview_plan_race/out/panel.json'),'lab/research/preview_plan_race/out/panel.json');
 load(path.join(lab,'research/simulator_throughput/teacher_adapter/roster_qualification/manifest.json'),'lab/research/simulator_throughput/teacher_adapter/roster_qualification/manifest.json');
 const earlyBytes=pin(early,'ac0c68e5c06f73972e7b19c40c7a81f725f5c9901cce8aeb370da95b1af89812');
 walk(E,JSON.parse(earlyBytes));panels.push({label:'prospective early-regret team export',sha256:sha(earlyBytes)});
 for(const rel of ['research/meta_trajectories/public-showdown-manifest.json','research/meta_public_bo3/source-catalog.json'])load(path.join(root,rel),rel);
 // Recover named provider keys only from exactly byte-matched historical source rows at selected event/place.
 // No fetching forgotten records, no user name/placement history export.
 let resolved=0,unresolved=[];
 for(const {event,placing} of E.eventPlaces.values()){
  const direct=R.teams.filter(t=>t.event===event&&t.placing===placing);
  if(direct.length===1){E.accounts.add(direct[0].playerKey);resolved++;continue;}
  const hashes=E.standingsHashes.get(event),files=legacyCaches.flatMap(c=>[path.join(c,event+'.json'),path.join(c,event+'.standings.json')]);
  let found=false;
  for(const f of files){
   if(!fs.existsSync(f)||!hashes)continue;
   const b=fs.readFileSync(f);if(!hashes.has(sha(b)))continue;
   const xs=JSON.parse(b).filter(r=>r.placing===placing&&typeof r.player==='string');
   if(xs.length===1){E.accounts.add(account(xs[0].player));resolved++;found=true;break;}
  }
  if(!found)unresolved.push({event,placing});
 }
 return {E,summary:{priorAccountKeys,priorBaseSixes,excludedEvents:E.events.size,excludedAccountKeys:E.accounts.size,excludedBaseSixes:E.baseSix.size,
   namedPanelHashes:panels,accountMatchesResolvedFromSourcePlacings:resolved,unresolvedOlderSourcePlacings:unresolved,
   crossProviderShowdownKeys:E.showdownKeys.size}};
}
function qualifyRows(rows,e,E,nextValidator){
 const out=[],counts={};
 const reject=x=>{counts[x]=(counts[x]??0)+1;};
 for(const r of rows){
  if(!Number.isInteger(r.placing)||r.placing<1||r.placing>F.maxPlace)continue;
  if(!Array.isArray(r.decklist)||r.decklist.length!==6){reject('missingPublicSix');continue;}
  let t;try{t=r.decklist.map(m=>readSet(m,dex));}catch(err){reject(err.message);continue;}
  const k=six(t);if(!k){reject('nonUniqueBaseFamily');continue;}
  const witness=t.map(({species,item,ability,nature,moves})=>({species,item,ability,nature,moves:[...moves],level:50,evs:{hp:1}}));
  if(validator.validateTeam(structuredClone(witness))||nextValidator.validateTeam(structuredClone(witness))){reject('nativeIllegalWitness');continue;}
  const a=account(r.player),nameCollision=[r.player,r.name].filter(Boolean).some(x=>E.showdownKeys.has(showdownName(x)));
  const reasons=[E.events.has(e.event)?'existingEvent':null,E.accounts.has(a)?'existingProviderAccount':null,E.baseSix.has(k)?'existingBaseSix':null,nameCollision?'potentialShowdownNameTextCollision':null].filter(Boolean);
  if(reasons.length){reject(reasons.join('+'));continue;}
  if(!r.player){reject('missingProviderAccount');continue;}
  // Source material only: no hidden SP/IV, no human decision/outcome, 15 combinatorial fours not a qualified simulation scope.
  out.push({event:e.event,placing:r.placing,playerKey:a,six:k,exactSheetSha256:sha(JSON.stringify(t)),publishedFields:['species','item','ability','nature','moves'],sp:null,
    nativeLegalWitnessBoth:true});
 }
 return {rowCount:rows.length,publicSixCount:rows.filter(r=>Array.isArray(r.decklist)&&r.decklist.length===6).length,topEightExamined:rows.filter(r=>r.placing>=1&&r.placing<=8).length,rejectionCounts:counts,accepted:out};
}
function selectDyads(events){
 // At most one dyad per archival event; preserve event/account/base six disjointness, no outcome ordering.
 const usedAccounts=new Set(),usedSix=new Set(),pairs=[];
 for(const e of [...events].sort((a,b)=>a.event.localeCompare(b.event))){
  const sorted=e.accepted.slice().sort((a,b)=>sha('preview-cost-fit-only/v1/'+a.event+'/'+a.exactSheetSha256).localeCompare(sha('preview-cost-fit-only/v1/'+b.event+'/'+b.exactSheetSha256)));
  const pair=sorted.flatMap((a,i)=>sorted.slice(i+1).map(b=>[a,b])).find(([a,b])=>a.playerKey!==b.playerKey&&a.six!==b.six&&[a,b].every(x=>!usedAccounts.has(x.playerKey)&&!usedSix.has(x.six)));
  if(!pair)continue;
  for(const x of pair){usedAccounts.add(x.playerKey);usedSix.add(x.six);}
  pairs.push({event:e.event,role:'reserved archival fit-only source candidate; no labels generated',registrations:pair});
 }
 return pairs;
}
function audit({teacher,lab,early,legacyCaches,cache,next}){
 if(execFileSync('git',['-C',next,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==CURRENT)throw Error('wrong current native revision');
 const nextValidator=require(path.resolve(next,'dist/sim')).TeamValidator.get('gen9championsvgc2026regmd');
 pin(path.join(cache,'index-page1.html'),F.index.sha256);
 const {E,summary}=buildExclusions({teacher,lab,early,legacyCaches});
 const oldProgressPath=path.join(teacher,'tests/fixtures/competitive/md-progress-holdout-v1.json');
 const progressBytes=fs.readFileSync(oldProgressPath),progress=JSON.parse(progressBytes);
 const events=[];
 for(const e of F.archival){
  pin(path.join(cache,e.event+'.details.html'),e.detailsSha256);
  const raw=pin(path.join(cache,e.event+'.standings.json'),e.standingsSha256),rows=JSON.parse(raw);
  const meta=F.datedRows.find(x=>x.event===e.event);
  if(rows.length!==meta.entrants||meta.entrants<F.minEntrants)throw Error('source count changed');
  const q=qualifyRows(rows,e,E,nextValidator);
  const source=progress.source_events.find(x=>x.event===e.event);
  const selected=progress.registrations.filter(r=>r.event===e.event);
  if(!source||source.source_sha!==e.standingsSha256||source.details_sha!==e.detailsSha256||!selected.length)throw Error('historical selected source match changed');
  events.push({event:e.event,sourceStandingSha256:e.standingsSha256,
   alreadyConsumedEvidence:{sourceManifest:'tests/fixtures/competitive/md-progress-holdout-v1.json',sourceManifestSha256:sha(progressBytes),
    exactStandingAndDetailsBytesMatch:true,selectedOldRegistrations:selected.map(({id,place,family})=>({id,placing:place,baseSix:six(family)}))},...q});
 }
 // Candidate preserved as metadata, not assigned to pilot or any held partition.
 const dyads=selectDyads(events);
 const prospective=F.datedRows.filter(e=>e.date.slice(0,10)>=F.eventDateCutoffExclusive&&e.entrants>=F.minEntrants&&!E.events.has(e.event));
 return {schema:'kirlia.md.preview-source-availability.v1',nativeRevision:P.nativeRevision,currentNativeRevision:CURRENT,officialSeason:F.officialSeason,freezeSha256:sha(fs.readFileSync(path.join(here,'freeze.json'))),
   scope:'Source-only feasibility, no outcome values consulted or generated. Native legality witness only with temporary HP point. Public provider account key and canonical base-six disjointness, conservative full frozen prior exclusion. All old named events in source metadata excluded. Unknown cross-provider aliases remain unknown; older placings lacking exact cache remain unresolved.',
   exclusionSummary:summary,
   prospective:{eligibleCompletedEventUpperBound:prospective.length,qualifyingClustersConfirmed:0,requiredForFullDesign:30,calibrationTarget:10,minimumCalGroups:9},
   archivalFitOnly:{events,maximumNamedScreenSameEventDyads:dyads.length,reservedCandidateDyads:dyads,realFitPilotRequired:2,realFitPilotShortfall:Math.max(0,2-dyads.length),fullDesignMissingGroupsEvenIfArchiveUsed:30-dyads.length},
   conclusions:['No time-forward real event group is available in the dated completed frame at this check.','No legitimate independent calibration or assessment cohort can be formed yet.','Both archival events already contributed selected registrations to md-progress; no archived fit dyad qualifies. Use separate, source-linked synthetic stress groups for cost-only pilot if independently qualified, clearly labeled. No synthetic substitution for actual assessment or confidence calibration.','No cap relaxation, no calibration from fit pilot, no repeated seed/order/roster as independent source.']};
}
if(require.main===module){
 const [teacher,lab,early,cache,next,output,...legacyCaches]=process.argv.slice(2);
 if(!teacher||!lab||!early||!cache||!next||!output||!legacyCaches.length)throw Error('node audit.cjs TEACHER_METADATA_ROOT LAB_METADATA_ROOT EARLY_EXPORT SOURCE_CACHE EXACT_7aa_ROOT OUTPUT OLD_SOURCE_CACHE [MORE_OLD_CACHES ...]');
 const result=audit({teacher,lab,early,cache,next,legacyCaches});
 fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n','utf8');
 console.log(JSON.stringify({prospective:result.prospective,archive:result.archivalFitOnly.events.map(({accepted,...x})=>({...x,accepted:accepted.length})),dyads:result.archivalFitOnly.maximumNamedScreenSameEventDyads,
 unresolvedOldPlacings:result.exclusionSummary.unresolvedOlderSourcePlacings.length,excludedSixes:result.exclusionSummary.excludedBaseSixes},null,2));
}
module.exports={six,newExclusions,walk,selectDyads,audit};
