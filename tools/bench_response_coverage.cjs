'use strict';
// Offline public replay diagnostic. Never runs a new planner search. A class
// count is coverage of observed executions, not chosen-command accuracy.
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {readPublic}=require('./bench_public_view.cjs');
const root=path.resolve(__dirname,'..');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/competitive/md-external-smoke-20261222.json')));
const id=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const set=s=>new Set(s.split(' '));
const groups={
 guard:set('protect detect spikyshield kingsshield banefulbunker silktrap burningbulwark wideguard quickguard endure'),
 speed_control:set('tailwind trickroom icywind electroweb bulldoze rocktomb thunderwave scaryface lowsweep stringshot cottonspore'),
 setup:set('swordsdance nastyplot calmmind dragondance irondefense bulkup shellsmash coil geomancy howl workup bellydrum quiverdance agility rockpolish shiftgear curse meditate acupressure focusenergy'),
 pivot:set('uturn voltswitch flipturn partingshot chillyreception batonpass teleport'),
 redirection:set('followme ragepowder spotlight'),
 screens:set('reflect lightscreen auroraveil'),
};
// Spell normalized move IDs explicitly; do not infer hidden effects or what
// the opponent intended from the resulting battle outcome.
const classes=[...Object.keys(groups),'switch','coordinated_guard','double_guard'];
function classSet(actions){
 const cs=new Set();
 for(const act of actions){
  if(act.kind==='switch'){cs.add('switch');continue;}
  if(!act.move)continue;
  for(const [group,moves] of Object.entries(groups))if(moves.has(id(act.move)))cs.add(group);
 }
 const guards=actions.filter(a=>groups.guard.has(id(a.move)));
 if(guards.length && actions.length>=2 && new Set(actions.map(a=>a.actor)).size>=2)cs.add('coordinated_guard');
 if(new Set(guards.map(a=>a.actor)).size>=2)cs.add('double_guard');
 return cs;
}
function matchingAct(a,b){
 return a.actor===b.actor && (a.kind==='switch'?b.kind==='switch' && a.switch_to===b.switch_to:!!a.move && a.move===b.move);
}
function observed(suffix,initial){
 let started=false;const labels=[],done=new Set(),faint=new Set();
 for(const line of suffix){
  const [,kind,who,what]=line.split('|');if(kind==='turn')break;
  if(/^p2[ab]:/.test(who||'')){
   const slot=who[2]==='a'?0:1,actor=initial[slot];
   if(kind==='faint')faint.add(slot);
   if(['switch','drag','replace'].includes(kind)){
    const manual=kind==='switch'&&!started&&!faint.has(slot)&&!line.includes('|[from]');
    if(!done.has(slot))labels.push({actor,kind:manual?'switch':'unlabelled_switch',switch_to:id(what.split(',')[0])});
    done.add(slot);
   }
   if(kind==='move'&&!done.has(slot)&&!faint.has(slot)&&!line.includes('|[from]')){
    labels.push({actor,kind:'move',move:id(what)});done.add(slot);
   }
  }
  if(kind==='move')started=true;
 }
 return labels;
}
function publicObservation(game){
 const replay=JSON.parse(execFileSync('curl',['-fsSL','--max-time','15',game.source],{encoding:'utf8',maxBuffer:8*1024*1024}));
 if(replay.formatid!==manifest.metadata.format||crypto.createHash('sha256').update(replay.log).digest('hex')!==game.public_log_sha256)throw Error('Frozen replay changed');
 const lines=replay.log.split('\n'),i=lines.findIndex(line=>line==='|turn|1');
 if(i<0)throw Error('No first-turn cutoff');
 const prefix=readPublic(lines.slice(0,i+1),0);
 const initial=Object.keys(prefix.slots).sort().map(k=>prefix.slots[k]);
 if(initial.length!==2)throw Error('No two-active opening');
 return {labels:observed(lines.slice(i+1),initial),initial,
   revealed:initial.map(m=>({actor:m,moves:prefix.records[m].moves,ability:prefix.records[m].ability,item:prefix.records[m].item,item_active:prefix.records[m].item_active}))};
}
function grade(row,observation){
 const labels=(row.observed_opponent||observation?.labels||[]).filter(a=>a.kind!=='unlabelled_switch');
 const unlabelled=(row.observed_opponent||observation?.labels||[]).filter(a=>a.kind==='unlabelled_switch').length;
 const seenClasses=classSet(labels);
 // "Coordinated" requires BOTH actors executed non-ambiguous labels, and one
 // used a guard. It is co-occurrence, never proof of actual intent.
 const responses=Array.isArray(row.screened_opponent_responses)?row.screened_opponent_responses:null;
 const classesSeen=Object.fromEntries(classes.map(c=>{
  const matching=responses?.filter(r=>classSet(r.actions).has(c));
  return [c,{observed:seenClasses.has(c),screened:responses===null?null:matching.length>0}];
 }));
 const completeJoint=new Set(labels.map(a=>a.actor)).size===2;
 const jointExecution=completeJoint&&responses!==null?responses.some(r=>labels.every(a=>r.actions.some(b=>matchingAct(a,b)))):null;
 const exact=labels.map(a=>({actor:a.actor,kind:a.kind,move:a.move,switch_to:a.switch_to,
  in_assumed_set:a.kind==='move'?(row.assumed_foe?.find(m=>m.species===a.actor)?.moves?.includes(a.move)??null):null,
  screened:responses===null?null:responses.some(r=>r.actions.some(b=>matchingAct(a,b)))}));
 // Relative weight share is a within-world summary over screened replies only,
 // not a calibrated probability or a measure of missing candidates.
 const byWorld={};
 for(const r of responses||[])(byWorld[r.scenario] ||= []).push(r);
 for(const [world,rs] of Object.entries(byWorld)){
  if(!rs.every(r=>Number.isFinite(r.relative_weight)&&r.relative_weight>=0))continue;
  const total=rs.reduce((s,r)=>s+r.relative_weight,0);
  if(total<=0)continue;
  for(const c of classes){const r=classesSeen[c];(r.relative_share ||= {})[world]=rs.filter(x=>classSet(x.actions).has(c)).reduce((s,x)=>s+x.relative_weight,0)/total;}
 }
 const revealed=[];
 for(const seen of observation?.revealed||[]){
  const assumed=row.assumed_foe?.find(m=>m.species===seen.actor);
  if(!assumed)continue;
  for(const m of seen.moves||[])revealed.push({kind:'move',preserved:assumed.moves.includes(m)});
  if(seen.ability)revealed.push({kind:'ability',preserved:assumed.ability===seen.ability});
  if(seen.item&&seen.item_active!==false)revealed.push({kind:'item',preserved:assumed.item===seen.item});
 }
 return {id:row.id,labels:exact,unlabelled,joint_execution_covered:jointExecution,classes:classesSeen,screened_replies:responses?.length??null,revealed};
}
function aggregate(rows){
 return {openings:rows.length,
  with_screened_responses:rows.filter(r=>r.screened_replies!==null).length,
  classes:Object.fromEntries(classes.map(c=>{
   const present=rows.filter(r=>r.classes[c].observed);
   const measured=present.filter(r=>r.classes[c].screened!==null);
   return [c,{observed_openings:present.length,measured:measured.length,covered:measured.length?measured.filter(r=>r.classes[c].screened).length:null}];
  })),
  labelled_actions:rows.flatMap(r=>r.labels).length,
  joint_execution:{measured:rows.filter(r=>r.joint_execution_covered!==null).length,covered:rows.filter(r=>r.joint_execution_covered===true).length},
  assumed_moves:{measured:rows.flatMap(r=>r.labels).filter(a=>a.in_assumed_set!==null).length,
    hits:rows.flatMap(r=>r.labels).filter(a=>a.in_assumed_set===true).length},
  revealed_fields:{measured:rows.flatMap(r=>r.revealed).length,preserved:rows.flatMap(r=>r.revealed).filter(a=>a.preserved).length}};
}
if(require.main===module){
 const filename=process.argv[2];
 if(!filename)throw Error('Usage: node tools/bench_response_coverage.cjs REVIEW.jsonl [--fetch-observations]');
 const rows=fs.readFileSync(filename,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse),out=[];
 for(const g of manifest.games){
  const row=rows.find(r=>r.id===g.id)||{id:g.id};
  try{
   const obs=process.argv.includes('--fetch-observations')?publicObservation(g):null;
   if(!obs&&!row.observed_opponent)throw Error('No observed labels; regenerate review or use --fetch-observations');
   out.push(grade(row,obs));
  }catch(error){console.error(g.id,String(error.message));}
 }
 console.log(JSON.stringify({manifest_games:manifest.games.length,summary:aggregate(out),rows:out},null,2));
}
module.exports={observed,classSet,grade,aggregate};
