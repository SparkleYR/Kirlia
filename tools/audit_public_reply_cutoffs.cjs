'use strict';
// Optional completed PUBLIC replay analysis. Run outside hard-clock timing.
// Prediction functions receive only protocol lines at/before the selected
// turn marker plus the visible six. Suffix labels are loaded AFTER prediction.
// A single prior-inferred world tests the stock screen; it is not a full phone
// forecast, exact opposing registration, or a calibrated opponent probability.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const {readPublic,guess}=require('./bench_public_view.cjs');
const {classSet}=require('./bench_response_coverage.cjs');
const {auditLog}=require('./audit_public_response_turns.cjs');
const id=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const species=s=>id(String(s||'').split(',')[0]);
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const safeError=e=>String(e.message||e).replace(/https?:\/\/[^\s'\"]+/g,'[public replay]').replace(/gen9championsvgc2026regmd-\d+/g,'[public replay ID]');
const ROOT=path.resolve(__dirname,'..');
const MANIFEST=path.join(ROOT,'tests/fixtures/competitive/md-external-smoke-20261222.json');

function hp(condition){
 const m=/^(\d+)\/(\d+)(?:\s|$)/.exec(condition||'');
 if(!m||+m[2]===0||+m[1]>+m[2])return null;
 return +m[1]/+m[2];
}
function visibleHP(prefix){
 const slots={},known={p1:{},p2:{}};
 for(const line of prefix){
  const [,kind,who,what,extra]=line.split('|');
  if(!/^p[12][ab]:/.test(who||''))continue;
  const slot=who.slice(0,3),side=slot.slice(0,2),prior=slots[slot];
  if(kind==='switch'||kind==='drag'||kind==='replace'){
   const m=species(what),h=hp(extra);
   if(kind==='replace'&&prior&&prior.species!==m)delete known[side][prior.species];
   slots[slot]={species:m,hp:h};known[side][m]=h;
  }else if(kind==='detailschange'||kind==='-formechange'){
   if(!prior)continue;
   const m=species(what);
   if(m!==prior.species)delete known[side][prior.species];
   slots[slot]={species:m,hp:prior.hp};known[side][m]=prior.hp;
  }else if(prior&&['-damage','-heal','-sethp'].includes(kind)){
   prior.hp=hp(what);known[side][prior.species]=prior.hp;
  }else if(prior&&kind==='faint'){
   known[side][prior.species]=0;delete slots[slot];
  }
 }
 return {slots,known};
}
function eligiblePrefix(prefix){
 const explicit=visibleHP(prefix),own=readPublic(prefix,1),foe=readPublic(prefix,0);
 if(own.turn!==foe.turn||!own.turn)return {reason:'missing turn boundary'};
 const views=[own,foe],active=[];
 for(const [i,v] of views.entries()){
  const side='p'+(i+1),rows=[];
  for(const pos of ['a','b']){
   const slot=side+pos,state=explicit.slots[slot],species=v.slots[slot],record=v.records[species];
   if(!state||!species||!record||record.fainted||state.species!==species)return {reason:'not two identified living actors per side'};
   if(!Number.isFinite(state.hp)||state.hp<=0||!Number.isFinite(record.hp)||Math.abs(state.hp-record.hp)>1e-9)
    return {reason:'explicit active HP missing or parser disagrees'};
   rows.push(species);
  }
  if(new Set(rows).size!==2)return {reason:'ambiguous actor identity'};
  if(rows.includes('dondozo')&&rows.some(m=>m.startsWith('tatsugiri')))
   return {reason:'Commander interaction not reconstructed by this public adapter'};
  active.push(rows);
 }
 return {turn:own.turn,views,active,explicit};
}
function makeRequest(dex,prefix,teams){
 const cut=eligiblePrefix(prefix);if(cut.reason)return cut;
 const {turn,views,active,explicit}=cut;
 const ledger={turn,field:views[1].field,sides:views[1].sides,pokemon:{own:views[0].records,opponent:views[1].records}};
 const scenario={own:[],opponent:[],bench:{own:[],opponent:[]},allow_mega:{},known_four:{},use_actor:true};
 for(const [i,v] of views.entries()){
  const side=i?'opponent':'own',p='p'+(i+1),roster=teams[p].map(id);
  const visible=new Set(active[i]);
  for(const [m,r] of Object.entries(v.records))r.active_turns=Math.max(0,turn-Math.max(1,r.entry??turn));
  const project=m=>guess(dex,m,v.records[m],roster);
  scenario[side]=active[i].map(project);
  // Only a previously seen, confirmed living reserve with an explicitly
  // observed HP ratio is representable. Preview alone is not bring evidence.
  const reserve=Object.keys(v.records).filter(m=>!visible.has(m)&&!v.records[m].fainted&&
    Number.isFinite(explicit.known[p][m])&&explicit.known[p][m]>0&&
    Number.isFinite(v.records[m].hp)&&Math.abs(v.records[m].hp-explicit.known[p][m])<1e-9);
  if(reserve.length>2)return {reason:'too many confirmed reserves; ambiguous form history'};
  scenario.bench[side]=reserve.map(project);
  scenario.allow_mega[side]=!v.foeMega;
  const seenBases=new Set(Object.keys(v.records).filter(m=>Object.hasOwn(explicit.known[p],m))
   .map(m=>id(dex.species.get(m).baseSpecies||m)));
  if(seenBases.size>4)return {reason:'more than four seen base species; ambiguous roster history'};
  scenario.known_four[side]=seenBases.size===4;
 }
 return {request:{scenarios:[scenario],ledger,joint:true,depth:1},turn};
}
function descriptor(b,side,cmd){
 const s=b.sides[side];
 return cmd.split(',').flatMap((part,slot)=>{
  const [kind,n]=part.trim().split(' '),actor=s.active[slot]?.species.id;
  if(!actor||kind==='pass')return [];
  if(kind==='switch')return [{kind:'switch',actor,switch_to:s.pokemon[+n-1]?.species.id}];
  if(kind==='move')return [{kind:'move',actor,move:s.active[slot]?.moveSlots[+n-1]?.id}];
  return [];
 });
}
function same(a,b){
 return a.actor===b.actor&&(a.kind==='switch'?b.kind==='switch'&&a.switch_to===b.switch_to:a.move&&a.move===b.move);
}
function covers(labels,alternatives){return alternatives.some(r=>labels.every(a=>r.actions.some(b=>same(a,b))));}
function represented(a,scenario){
 const actor=scenario.opponent.find(x=>x.species===a.actor);
 if(!actor)return 'actor not represented';
 if(a.kind==='switch')return scenario.bench.opponent.some(x=>x.species===a.switch_to)?null:'switch destination not confirmed';
 return actor.moves.includes(a.move)?null:'executed move not in inferred set';
}
function grade(observed,scenario,prediction){
 const labels=observed.labels||[],legal=prediction.legal,screened=prediction.responses;
 const details=labels.map(a=>{
  const missing=represented(a,scenario);
  return {...a,representation_limit:missing,legal:missing?null:covers([a],legal),
    screened:missing?null:covers([a],screened)};
 });
 let jointStatus='incomplete or censored opposing execution';
 if(observed.full_joint_observed){
  if(details.some(a=>a.representation_limit))jointStatus='representation-limited';
  else if(!covers(labels,legal))jointStatus='not established legal in inferred world';
  else jointStatus=covers(labels,screened)?'screened':'legal in inferred world, absent from screen';
 }
 const observedClasses=[...classSet(labels)];
 const classCoverage=observedClasses.map(c=>({class:c,
  present_in_legal:legal.some(r=>classSet(r.actions).has(c)),
  present_in_screen:screened.some(r=>classSet(r.actions).has(c))}));
 return {labels:details,initial_actor_slots:observed.initial_actors,unknown_actions:observed.unknown,
  joint_status:jointStatus,class_coverage:classCoverage,
  class_notes:'Class presence is not exact destination/actor agreement; targets and chosen command intent are not inferred.'};
}
function runStock(owner,request,maxChoose){
 const {createPosition,analyzeLive}=require('../src/python/kirlia/simulator/live-model.cjs');
 // request.scenarios contains exactly one prior-inferred world.
 const start=performance.now(),root=createPosition(owner,request.scenarios[0],request.ledger);
 let legal;
 try{legal=owner.legal(root,1).map(choice=>({actions:descriptor(root,1,choice)}));}
 finally{root.destroy();}
 const legalProbeMs=performance.now()-start;
 let nodes=0;const proto=owner.sim.Battle.prototype,old=proto.choose,limit=Error('stock choose budget');
 proto.choose=function(...args){if(nodes>=maxChoose)throw limit;nodes++;return old.apply(this,args);};
 const t=performance.now();
 try{
  const res=analyzeLive(owner,request);
  return {legal,legal_probe_ms:legalProbeMs,legal_probe_initial_choices:2,nodes,ms:performance.now()-t,
   responses:res.scenarios[0].responses.map(r=>({actions:r.actions,relative_weight:r.relative_weight??null})),
   policy_active:res.policy?.active??false};
 }catch(e){return {error:e===limit?'stock choose budget':String(e.message),nodes,ms:performance.now()-t};}
 finally{proto.choose=old;}
}
function loadGame(game,format){
 const replay=JSON.parse(execFileSync('curl',['-fsSL','--max-time','15',game.source],{encoding:'utf8',maxBuffer:8*1024*1024}));
 if(replay.formatid!==format||sha(replay.log)!==game.public_log_sha256)throw Error('Frozen public replay changed');
 // Completion verification only; no move labels or suffix used by predictors.
 if(!replay.log.split('\n').some(l=>/^\|(win|tie)(\||$)/.test(l)))throw Error('Incomplete public replay');
 return replay.log.split('\n');
}
function summarize(rows,eligible){
 const accepted=rows.filter(r=>r.grade),statuses={};
 for(const r of accepted){const k=r.grade.joint_status;statuses[k]=(statuses[k]||0)+1;}
 const labels=accepted.flatMap(r=>r.grade.labels),classes=accepted.flatMap(r=>r.grade.class_coverage);
 const classCounts={};
 for(const c of classes){
  const x=classCounts[c.class]||={observed:0,legal_class_present:0,screened_class_present:0};
  x.observed++;x.legal_class_present+=Number(c.present_in_legal);x.screened_class_present+=Number(c.present_in_screen);
 }
 const measured=accepted.filter(r=>['screened','legal in inferred world, absent from screen'].includes(r.grade.joint_status));
 return {eligible_prefixes_considered:eligible,attempted_cutoffs:rows.length,measured_stock_cutoffs:accepted.length,
  stock_errors:rows.length-accepted.length,observed_initial_labels:labels.length,representation_limited_labels:labels.filter(a=>a.representation_limit).length,
  represented_legal_labels:labels.filter(a=>a.legal===true).length,represented_legal_screened_labels:labels.filter(a=>a.legal===true&&a.screened===true).length,
  joint_statuses:statuses,exact_joint_measured:measured.length,exact_joint_screened:measured.length?measured.filter(r=>r.grade.joint_status==='screened').length:null,
  class_coverage:classCounts};
}
if(require.main===module){
 const opt=(n,d)=>{const i=process.argv.indexOf(n);return i<0?d:process.argv[i+1];};
 const scope=opt('--scope','opening'),limit=Number(opt('--max-later-per-game','1')),budget=Number(opt('--max-choose','8192'));
 if(!['opening','later','both'].includes(scope)||!Number.isSafeInteger(limit)||limit<0||!Number.isSafeInteger(budget)||budget<1)
  throw Error('Use --scope opening|later|both, optional --max-later-per-game N and --max-choose N');
 const manifest=JSON.parse(fs.readFileSync(MANIFEST));
 const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
 const owner=new Simulator(path.join(ROOT,'out/engine/md/upstream'),manifest.metadata.format),dex=owner.sim.Dex.mod('champions');
 const rows=[],errors=[],skipped={};let considered=0;
 for(const [i,g] of manifest.games.entries()){
  try{
   const lines=loadGame(g,manifest.metadata.format),predictions=[];
   let later=0;
   // Predeclare turn one or the earliest eligible turn >=3, at most N per
   // game. Do not select based on whether a switch/Protect happened later.
   for(let at=0;at<lines.length;at++){
    const match=/^\|turn\|(\d+)$/.exec(lines[at]);if(!match)continue;
    const turn=+match[1],opening=turn===1&&scope!=='later',laterEligible=turn>=3&&scope!=='opening'&&later<limit;
    if(!opening&&!laterEligible)continue;
    const prefix=lines.slice(0,at+1);considered++;
    const base={game:i+1,turn,prefix_sha256:sha(prefix.join('\n'))};
    let built;
    try{built=makeRequest(dex,prefix,g.teams);}
    catch(e){if(laterEligible)later++;rows.push({...base,error:'prior projection unavailable: '+safeError(e)});continue;}
    if(built.reason){skipped[built.reason]=(skipped[built.reason]||0)+1;continue;}
    if(laterEligible)later++;
    try{
     const prediction=runStock(owner,built.request,budget);
     if(prediction.error)rows.push({...base,error:safeError(prediction.error),nodes:prediction.nodes,ms:prediction.ms});
     else predictions.push({base,built,prediction});
    }catch(e){rows.push({...base,error:'stock legality or analysis unavailable: '+safeError(e)});}
   }
   // Prediction finished for ALL selected cutoffs of this game before the
   // suffix is processed for actual labels. No future label enters a forecast.
   const actual=auditLog(lines.join('\n'),{includeLabels:true});
   if(actual.length!==g.turns_observed)throw Error('Frozen turn count mismatch');
   for(const {base,built,prediction} of predictions){
    const turn=actual.find(t=>t.turn===base.turn);
    if(!turn)throw Error('Missing observed cutoff');
    const scenario=built.request.scenarios[0];
    rows.push({...base,nodes:prediction.nodes,ms:prediction.ms,legal_probe_ms:prediction.legal_probe_ms,
     legal_probe_initial_choices:prediction.legal_probe_initial_choices,policy_active:prediction.policy_active,
     represented_opposing_moves:Object.fromEntries(scenario.opponent.map(m=>[m.species,m.moves])),
     confirmed_opposing_reserves:scenario.bench.opponent.map(m=>m.species),
     screened_opponent_responses:prediction.responses,legal_forecast_choices:prediction.legal.length,
     grade:grade(turn,scenario,prediction)});
   }
  }catch(e){errors.push({game:i+1,error:safeError(e)});}
 }
 console.log(JSON.stringify({scope,max_later_per_game:limit,max_stock_choose:budget,manifest_games:manifest.games.length,
  errors,skipped_prefixes:skipped,summary:summarize(rows,considered),rows,
  limits:'Single public-prior inferred world, not full phone production forecasts. Same public data family, one deterministic earliest eligible later cutoff per game by default, no population or win-strength claim. Relative screened weights uncalibrated. Exact labels are visible initial actor plus observed executed move or voluntary switch destination (not selected target or hidden command). Representation limits are not pruning misses.'},null,2));
}
module.exports={visibleHP,eligiblePrefix,makeRequest,grade,summarize};
