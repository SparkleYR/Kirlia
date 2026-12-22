'use strict';
// Read only complete public postgame protocol logs from the frozen replay
// manifest. Count observed opposing actions (P2), never hidden command intent,
// hidden sets, future information at a decision cutoff, or player nicknames.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..');
const MANIFEST=path.join(ROOT,'tests/fixtures/competitive/md-external-smoke-20261222.json');
const REVIEW=path.join(ROOT,'tests/fixtures/competitive/md-external-first-turn-review-20261222.jsonl');
const normalize=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const species=s=>normalize(String(s||'').split(',')[0]);
const GUARD=new Set('protect detect spikyshield kingsshield banefulbunker silktrap burningbulwark wideguard quickguard endure'.split(' '));
const PIVOT=new Set('uturn voltswitch flipturn partingshot chillyreception batonpass teleport'.split(' '));
const SLOTS=['p2a','p2b'];
const UNKNOWN=['fainted_before_label','cant_before_label','forced_or_ambiguous_change','called_move_only','unobserved_or_not_requested'];
const CHANGE=['post_faint_replacement','explicit_forced_drag','pivot_followup','tagged_or_late_switch','identity_reveal'];

function auditLog(log,{includeLabels=false}={}){
 const active=new Map(),turns=[];
 let current=null,terminal=false;
 function finish(){
  if(!current)return;
  const labels=[...current.labels.values()],unknown=[];
  for(const slot of current.initial.keys()){
   if(!current.labels.has(slot))unknown.push(current.censored.get(slot)||'unobserved_or_not_requested');
  }
  const guards=labels.filter(a=>a.kind==='move'&&GUARD.has(a.move));
  const switches=labels.filter(a=>a.kind==='switch');
  const protects=guards.filter(a=>a.move==='protect');
  const fullJoint=current.initial.size===2&&labels.length===2;
  const partner=fullJoint&&guards.length===1?labels.find(a=>a!==guards[0]):null;
  turns.push({...(includeLabels?{labels:structuredClone(labels)}:{}),turn:current.turn,initial_actors:current.initial.size,labelled_actions:labels.length,
   full_joint_observed:fullJoint,voluntary_switch_actions:switches.length,
   guard_actions:guards.length,protect_actions:protects.length,coordinated_protect:fullJoint&&protects.length>0,
   double_protect:fullJoint&&protects.length===2,coordinated_guard:fullJoint&&guards.length>0,
   double_guard:fullJoint&&guards.length===2,guard_partner_move:partner?.kind==='move',
   guard_partner_switch:partner?.kind==='switch',unknown,other_changes:current.other_changes});
  current=null;
 }
 for(const line of String(log).split('\n')){
  const [,kind,who,what]=line.split('|');
  if(kind==='turn'){
   finish();
   const turn=Number(who);if(!Number.isInteger(turn)||turn!==turns.length+1)throw Error('Nonconsecutive turn boundary');
   current={turn,initial:new Map(SLOTS.filter(s=>active.has(s)).map(s=>[s,active.get(s)])),
    labels:new Map(),censored:new Map(),lastMove:new Map(),fainted:new Set(),other_changes:[],started:false};
   continue;
  }
  if(kind==='win'||kind==='tie'){terminal=true;finish();break;}
  const slot=/^p[12][ab]:/.test(who||'')?who.slice(0,3):null;
  const opponent=slot&&SLOTS.includes(slot);
  // Replace is an identity disclosure (e.g. Illusion), not a selected switch.
  // Keep initial visible identity for the cutoff; update live slot identity
  // for the next turn, without using the later reveal to label hidden intent.
  if(slot&&['replace','detailschange','-formechange'].includes(kind)){
   active.set(slot,species(what));
   if(opponent&&current&&kind==='replace')current.other_changes.push('identity_reveal');
   continue;
  }
  if(slot&&['switch','drag'].includes(kind)){
   if(opponent&&current){
    const already=current.labels.has(slot),initial=current.initial.get(slot),prior=active.get(slot);
    const manual=kind==='switch'&&!current.started&&!already&&initial&&prior&&!current.fainted.has(slot)&&
      !line.includes('|[from]');
    if(manual)current.labels.set(slot,{actor:initial,kind:'switch',switch_to:species(what)});
    else{
     const change=kind==='drag'?'explicit_forced_drag':current.fainted.has(slot)?'post_faint_replacement':
      PIVOT.has(current.lastMove.get(slot))?'pivot_followup':'tagged_or_late_switch';
     current.other_changes.push(change);
     if(initial&&!already&&!current.censored.has(slot))current.censored.set(slot,'forced_or_ambiguous_change');
    }
    // A subsequent entrant's explicit move is not the initial actor's choice.
    if(initial&&!current.labels.has(slot)&&!current.censored.has(slot))current.censored.set(slot,'forced_or_ambiguous_change');
   }
   active.set(slot,species(what));continue;
  }
  if(kind==='faint'&&slot){
   if(opponent&&current){
    current.fainted.add(slot);
    if(current.initial.has(slot)&&!current.labels.has(slot)&&!current.censored.has(slot))
     current.censored.set(slot,'fainted_before_label');
   }
   active.delete(slot);continue;
  }
  if(current&&opponent&&kind==='cant'&&current.initial.has(slot)&&!current.labels.has(slot))
   current.censored.set(slot,'cant_before_label');
  if(current&&opponent&&kind==='move'){
   const called=line.includes('|[from]'),move=normalize(what);
   if(!called)current.lastMove.set(slot,move);
   const initial=current.initial.get(slot),blocked=current.censored.get(slot);
   if(initial&&!current.labels.has(slot)){
    if(called){if(!blocked)current.censored.set(slot,'called_move_only');}
    // A normal labelled move after a called move is still observable. After
    // a faint, forced change or cant we cannot attribute an entrant's move
    // to the original actor.
    else if(!blocked||blocked==='called_move_only'){
     current.labels.set(slot,{actor:initial,kind:'move',move});
     current.censored.delete(slot);
    }
   }
  }
  if(current&&(kind==='move'||kind==='cant'))current.started=true;
 }
 if(!terminal)throw Error('Incomplete replay; no public win/tie endpoint');
 return turns;
}
function summarize(turns){
 const sum=k=>turns.reduce((n,t)=>n+Number(t[k]||0),0),has=k=>turns.filter(t=>Boolean(t[k])).length;
 return {turns:turns.length,initial_actor_slots:sum('initial_actors'),labelled_actions:sum('labelled_actions'),
  two_actor_turns:turns.filter(t=>t.initial_actors===2).length,full_joint_observed:has('full_joint_observed'),
  voluntary_switch_turns:has('voluntary_switch_actions'),voluntary_switch_actions:sum('voluntary_switch_actions'),
  guard_turns:has('guard_actions'),guard_actions:sum('guard_actions'),coordinated_guard_turns:has('coordinated_guard'),
  exact_protect_turns:has('protect_actions'),exact_protect_actions:sum('protect_actions'),
  coordinated_exact_protect_turns:has('coordinated_protect'),double_exact_protect_turns:has('double_protect'),
  double_guard_turns:has('double_guard'),guard_partner_move_turns:has('guard_partner_move'),guard_partner_switch_turns:has('guard_partner_switch'),
  unknown_actions:Object.fromEntries(UNKNOWN.map(k=>[k,turns.flatMap(t=>t.unknown).filter(x=>x===k).length])),
  unlabelled_slot_changes:Object.fromEntries(CHANGE.map(k=>[k,turns.flatMap(t=>t.other_changes).filter(x=>x===k).length]))};
}
function fetchCompleted(game,format){
 const replay=JSON.parse(execFileSync('curl',['-fsSL','--max-time','15',game.source],{encoding:'utf8',maxBuffer:8*1024*1024}));
 if(replay.formatid!==format||crypto.createHash('sha256').update(replay.log).digest('hex')!==game.public_log_sha256)
  throw Error('Frozen public replay changed');
 const turns=auditLog(replay.log);
 if(turns.length!==game.turns_observed)throw Error('Frozen public turn count mismatch');
 return turns;
}
if(require.main===module){
 const manifest=JSON.parse(fs.readFileSync(MANIFEST)),rows=[],errors=[];
 for(const [i,g] of manifest.games.entries()){
  try{rows.push({game:i+1,turns:fetchCompleted(g,manifest.metadata.format)});}
  catch(e){errors.push({game:i+1,error:String(e.message)});}
 }
 const turns=rows.flatMap(r=>r.turns);
 const review=fs.readFileSync(REVIEW,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
 // Existing opening exports lack screened response arrays; even a future
 // array without a bound prefix/cutoff is not evidence of pre-action coverage.
 const exportRows=review.filter(r=>Array.isArray(r.screened_opponent_responses)).length;
 console.log(JSON.stringify({manifest_games:manifest.games.length,complete_verified_games:rows.length,
  errors,scope:'P2 initial actors over complete public replay turns only; action executions/switch evidence, not hidden intentions',
  whole_game:summarize(turns),opening_only:summarize(turns.filter(t=>t.turn===1)),
  later_turns:summarize(turns.filter(t=>t.turn>1)),
  per_game:rows.map(r=>({game:r.game,...summarize(r.turns)})),
  opening_rows_with_screened_reply_arrays:exportRows,verified_pre_action_reply_cutoffs:0,
  screened_joint_action_coverage:null,coverage_note:'No verified cutoff response export for these full-turn observations; do not infer coverage.'},null,2));
 if(errors.length)process.exitCode=1;
}
module.exports={auditLog,summarize};
