'use strict';
// Offline audit only. Compare factual six-sheet keys, not hidden stats or outcome records.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const {dex,validator}=require('../meta_only/build_prior.cjs').native();
const here=__dirname,root=path.resolve(here,'../..'),hash=b=>createHash('sha256').update(b).digest('hex'),key=x=>dex.toID(x);
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const species=x=>{const s=dex.species.get(x);if(!s.exists)throw Error('unrecognized species '+x);return s;};
const monKey=m=>[key(species(m.species).name),key(dex.items.get(m.item).name),key(dex.abilities.get(m.ability).name),key(dex.natures.get(m.nature).name),m.moves.map(x=>key(dex.moves.get(x).name)).sort().join(',')].join('|');
const family=x=>key(species(x).baseSpecies);
const sixKey=t=>t.map(monKey).sort().join('~');
const identity=t=>t.map(x=>key(species(x.species??x).name)).sort().join('|');
const base=t=>t.map(x=>family(x.species??x)).sort().join('|');
const basename=x=>x.split('/').map(family).sort().join('|');
const groupBy=(xs,key)=>{const m=new Map();for(const x of xs){const k=key(x);m.set(k,[...(m.get(k)||[]),x]);}return m;};
const matches=(m,k)=>m.get(k)||[];
const accountHash=x=>hash('kirlia-meta-trajectory-account/v1/'+String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'')).slice(0,32);
const limitHash=x=>hash('kirlia/limitless-account/v1/'+String(x).toLowerCase()).slice(0,32);
const NEXT='7aa073fb2e466ad984fa24619312f87e42543a46';
function audit({cache,early,vr,next}){
 const nextPath=path.resolve(next);if(execFileSync('git',['-C',nextPath,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==NEXT)throw Error('wrong candidate simulator revision');
 const nextValidator=require(path.join(nextPath,'dist/sim')).TeamValidator.get('gen9championsvgc2026regmd');
 const local=read(path.join(here,'source-catalog.json'));
 const priorFile=path.join(root,'research/meta_only/observed-sets.json');
 const prior=read(priorFile),reg=read(path.join(root,'research/meta_only/registration-teams.json'));
 if(reg.priorSha256!==hash(fs.readFileSync(priorFile)))throw Error('joint prior changed');
 const regs=reg.teams.map(r=>({...r,team:r.sets.map(s=>prior.species[s.family].sets[s.index])}));
 const flat=new Set(Object.values(prior.species).flatMap(x=>x.sets.map(monKey)));
 const full=groupBy(regs,r=>sixKey(r.team)), forms=groupBy(regs,r=>identity(r.team)), families=groupBy(regs,r=>base(r.team));
 const aliases=new Map();
 // Name text collisions across providers are a conservative EXCLUSION cue only, never identity evidence.
 // Raw source files already pinned for the frozen registration audit; do not retain country/names.
 for(const [event,e] of Object.entries(prior.events)){
  const b=fs.readFileSync(path.join(cache,event+'.json'));
  if(hash(b)!==e.sha256)throw Error('source cache hash changed '+event);
  const accepted=new Set(regs.filter(r=>r.event===event).map(r=>r.playerKey));
  for(const row of JSON.parse(b)){
   const lk=limitHash(row.player);
   if(!accepted.has(lk))continue;
   for(const label of [row.player,row.name]){if(!label)continue;const h=accountHash(label);aliases.set(h,new Set([...(aliases.get(h)||[]),lk]));}
  }
 }
 const old=read(path.join(root,'research/meta_trajectories/public-showdown-manifest.json'));
 const oldAccounts=new Set(old.records.flatMap(r=>r.playerKeys));
 const oldBase=new Set(old.records.flatMap(r=>r.previewSpecies.map(base)));
 const panels=[];
 function panel(name,file,extract){
  const bytes=fs.readFileSync(file),keys=extract(JSON.parse(bytes));
  panels.push({name,sha256:hash(bytes),count:keys.length,keys:new Set(keys)});
 }
 const lp=(name,f,ex)=>panel(name,path.join(root,f),ex);
 lp('shared-slate-holdout','research/shared_slate_holdout/panel.json',x=>x.rosters.map(r=>base(r.team)));
 lp('oracle-v2','research/oracle_v2/panel.json',x=>x.rosters.map(r=>base(r.team)));
 lp('shared-slate-v2','research/shared_slate_v2/manifest.json',x=>x.groups.flatMap(g=>g.teams.map(base)));
 lp('teacher-transfer-v1','research/teacher-transfer-v1/manifest.json',x=>x.groups.flatMap(g=>g.teams.map(base)));
 lp('md-recovery','tests/fixtures/competitive/md-recovery-panel-v1.json',x=>x.rosters.map(r=>basename(r.registration)));
 lp('md-elite','tests/fixtures/competitive/md-elite-panel-v2.json',x=>x.events.map(r=>basename(r.registration)));
 lp('md-progress','tests/fixtures/competitive/md-progress-holdout-v1.json',x=>x.registrations.map(r=>basename(r.family)));
 const earlyBytes=fs.readFileSync(early);
 if(hash(earlyBytes)!=='ac0c68e5c06f73972e7b19c40c7a81f725f5c9901cce8aeb370da95b1af89812')throw Error('early roster seal changed');
 panel('prospective-early-regret',early,x=>x.groups.flatMap(g=>g.teams.map(t=>t.six)));
 for(const [file,label] of [['meta-verify-teams.json','victory-road-verify'],['meta-replica-teams.json','victory-road-replica']]){
  panel(label,path.join(vr,file),x=>x.map(t=>base(t.team)));
 }
 const rows=[];for(const r of local.records){
  if(r.ratingMetadata!==null)throw Error('unexpected rating metadata: source selection did not qualify ranks');
  for(let i=0;i<2;i++){
   const t=r.sheets[i],p=r.playerKeys[i],f=base(t),exact=sixKey(t),ids=identity(t);
   if(t.some(m=>m.sp!==null||m.iv!==null))throw Error('hidden stats in OTS');
   const witness=t.map(({species,item,ability,nature,moves})=>({species,item,ability,nature,moves:[...moves],evs:{hp:1},level:50}));
   const errors=validator.validateTeam(structuredClone(witness));
   const nextErrors=nextValidator.validateTeam(structuredClone(witness));
   const oldPlayer=oldAccounts.has(p),aliasCount=aliases.get(p)?.size||0,matchedPanels=panels.filter(x=>x.keys.has(f)).map(x=>x.name);
   const exactRegs=matches(full,exact),sameForms=matches(forms,ids),sameBase=matches(families,f);
   rows.push({
    group:r.group,id:r.id,seat:i+1,playerKey:p,baseSix:f,exactSixHash:hash(exact),
    legalityWitness:{legal:errors===null,rejections:errors??[],candidateLegal:nextErrors===null,candidateRejections:nextErrors??[],spNotObserved:true},
    prior:{individualExactSets:t.filter(m=>flat.has(monKey(m))).length,exactSixRows:exactRegs.length,exactSixEvents:[...new Set(exactRegs.map(x=>x.event))].sort(),formSixRows:sameForms.length,baseSixRows:sameBase.length,
    baseSixEvents:[...new Set(sameBase.map(x=>x.event))].sort()},
    previousShowdownAccountKey:oldPlayer,previousShowdownBaseSix:oldBase.has(f),
    potentialPriorAccountNameTextMatches:aliasCount,selectedPanelBaseSixMatches:matchedPanels,
   });
  }
 }
 const groups=[...groupBy(rows,r=>r.group)].map(([id,rs])=>{
  const p=groupBy(rs,r=>r.playerKey);const sameTeams=[...p.values()].every(xs=>new Set(xs.map(x=>x.exactSixHash)).size===1);
  const stableTwoPlayers=p.size===2&&[...p.values()].every(xs=>xs.length===3);
  const clean=rs.every(r=>r.legalityWitness.legal&&r.legalityWitness.candidateLegal&&r.prior.baseSixRows===0&&!r.previousShowdownAccountKey&&!r.previousShowdownBaseSix&&r.potentialPriorAccountNameTextMatches===0&&!r.selectedPanelBaseSixMatches.length);
  return {group:id,gameRecords:rs.length/2,seatRecords:rs.length,distinctAccountKeys:p.size,stableTwoPlayers,stablePerAccountExactSheet:sameTeams,
    strictNamedOverlapScreenPass:stableTwoPlayers&&sameTeams&&clean,
    caution:'Retrospective one-event, repeated-series observations, not fresh or independent top-ranked games even if the checks pass.'};
 });
 return {schema:'kirlia.md.public-ots-overlap.v1',nativeRevision:prior.nativeRevision,candidateNativeRevision:NEXT,
   inputHashes:{sourceCatalog:hash(fs.readFileSync(path.join(here,'source-catalog.json'))),prior:hash(fs.readFileSync(priorFile)),joint:hash(fs.readFileSync(path.join(root,'research/meta_only/registration-teams.json')))},
   method:'Exact normalized canonical species/item/nature/ability/four moves, then exact form six and broader base-species six. No SP imputation except isolated native validator witness. Identical normalized public account name text across source services is a potential overlap, not person identity; aliases never retained. All same-series and same-event dependencies preserved.',
   panels:panels.map(({keys,...x})=>x),priorRows:regs.length,priorEvents:Object.keys(prior.events).length,
   rows,groups,summary:{seatRecords:rows.length,distinctAccountKeys:new Set(rows.map(r=>r.playerKey)).size,distinctExactSheets:new Set(rows.map(r=>r.exactSixHash)).size,
     legalSeats:rows.filter(r=>r.legalityWitness.legal).length,candidateLegalSeats:rows.filter(r=>r.legalityWitness.candidateLegal).length,exactSixOverlapSeats:rows.filter(r=>r.prior.exactSixRows).length,baseSixOverlapSeats:rows.filter(r=>r.prior.baseSixRows).length,
     oldShowdownAccountOverlapSeats:rows.filter(r=>r.previousShowdownAccountKey).length,potentialCrossProviderAccountTextSeats:rows.filter(r=>r.potentialPriorAccountNameTextMatches).length,
     selectedPanelOverlapSeats:rows.filter(r=>r.selectedPanelBaseSixMatches.length).length,strictGroupScreenPasses:groups.filter(r=>r.strictNamedOverlapScreenPass).length},
   limitations:['Base-species matching intentionally conflates distinct forms for exclusion.','No cross-provider account identity guarantee, alias linkage may be missed; names alone are not unique.','No prospective split; December 23 registration snapshot postdates these games.','Only exact compared named panels are screened; no claim to exclude all possible prior fixtures.','Native legality under both separately pinned simulators is a witness, not proof of actual game version or stats.']};
}
if(require.main===module){
 const [cache,early,vr,next,out]=process.argv.slice(2);
 if(!cache||!early||!vr||!next||!out)throw Error('node overlap.cjs PINNED_SOURCE_CACHE EARLY_SEAL_JSON VR_NORMALIZED_DIR EXACT_7aa_NATIVE_ROOT OUTPUT');
 const a=audit({cache,early,vr,next});fs.writeFileSync(out,JSON.stringify(a,null,2)+'\n','utf8');console.log(JSON.stringify({summary:a.summary,groups:a.groups},null,2));
}
module.exports={audit};
