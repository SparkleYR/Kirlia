'use strict';
// EXPERIMENTAL offline synthetic-practice challenger. Fork of frozen clock_policy.cjs;
// intentionally separate so prior sealed campaign hashes stay unchanged.
// Optional offline practice/review controller. The caller supplies only the
// production forecast request at the decision cutoff; no hidden battle or RNG.
// A synchronous worker emits completed milestones to its external watchdog.
const {performance}=require('node:perf_hooks');
const {owner,sim,independent,realCommand,withoutActor,analyzeLive,rankPairs}=require('./strategy_eval.cjs');
const {createPosition,value}=require('../src/python/kirlia/simulator/live-model.cjs');
const manual=require('../src/python/kirlia/simulator/manual-policy.cjs');
const ARMS=['staged'];
const GUARD=new Set('protect detect spikyshield kingsshield banefulbunker silktrap burningbulwark wideguard quickguard endure'.split(' '));
const SPEED=new Set('tailwind trickroom icywind electroweb bulldoze rocktomb thunderwave scaryface stringshot cottonspore lowsweep'.split(' '));
const REDIRECT=new Set('followme ragepowder spotlight'.split(' '));
const STAGES=[
 {stage:'screened',candidates:4,replies:6,samples:1},
 {stage:'refined',candidates:8,replies:6,samples:2},
];
// Lean challenger retains the contextual reply reservations but bounds each
// complete comparison grid. No early adoption of a partially compared row.
const LEAN_STAGES=[
 {stage:'screened',candidates:3,replies:5,samples:1},
 {stage:'refined',candidates:6,replies:5,samples:1},
];
const seed=(world,sample)=>[71,world+1,sample+1,321]; // common random numbers; not the observed game's RNG

function details(b,side,cmd){
 const team=b.sides[side];
 return cmd.split(',').flatMap((token,slot)=>{
  const [kind,n,t,...rest]=token.trim().split(' ');
  if(kind==='pass')return [];
  const actor=team.active[slot];if(!actor)throw Error('Missing command actor');
  if(kind==='switch')return [{kind:'switch',slot,actor:actor.species.id,switch_to:team.pokemon[+n-1].species.id}];
  if(kind!=='move')throw Error('Unsupported joint command');
  const move=b.dex.moves.get(actor.moveSlots[+n-1].id),loc=/^-?\d+$/.test(t)?+t:0;
  const target=loc?(loc<0?team:team.foe).active[Math.abs(loc)-1]:null;
  return [{slot,actor:actor.species.id,move:move.id,target:target?.species.id||null,
    target_side:loc<0?'ally':loc>0?'foe':null,spread:['allAdjacent','allAdjacentFoes'].includes(move.target),
    priority:move.priority||0,mega:[t,...rest].find(x=>x?.startsWith('mega'))||null}];
 });
}
function key(actions){
 return JSON.stringify(actions.map(a=>[a.slot,a.actor,a.kind||'move',a.move||null,a.switch_to||null,
  a.target_side||null,a.target||null,a.mega||null]));
}
function occupied(b,side,cmd){
 const team=b.sides[side];
 return cmd.split(',').every(token=>{
  const m=/^move \d+ (-?\d+)/.exec(token.trim());
  if(!m)return true;
  const loc=+m[1],target=(loc<0?team:team.foe).active[Math.abs(loc)-1];
  return !!target&&!target.fainted&&!target.volatiles.commanding;
 });
}
function usable(b,side,scenario){
 const name=side?'opponent':'own';
 const native=owner.legal(b,side).filter(c=>scenario.allow_mega?.[name]||!c.includes('mega'));
 const raw=native.filter(c=>
  details(b,side,c).every(a=>!['fakeout','firstimpression'].includes(a.move)||b.sides[side].active[a.slot].activeMoveActions===0));
 const live=raw.filter(c=>occupied(b,side,c));
 // A failed entry-only move may still be the only native legal input,
 // e.g. an exhausted or locked set with no switch. Never invent a pass.
 return live.length?live:raw.length?raw:native;
}
function classes(b,side,cmd){
 const tags=new Set();
 for(const a of details(b,side,cmd)){
  if(a.kind==='switch'){tags.add('positioning');continue;}
  const m=b.dex.moves.get(a.move);
  if(m.category!=='Status'){
   tags.add('attack');
   const mon=b.sides[side].active[a.slot];
   if(m.priority>0||(m.id==='grassyglide'&&b.field.terrain==='grassyterrain'&&mon.isGrounded()))tags.add('priority');
   else tags.add('ordinary');
  }
  if(a.move==='fakeout'&&b.sides[side].active[a.slot].activeMoveActions===0)tags.add('fresh-fakeout');
  if(a.mega)tags.add('mega');
  if(GUARD.has(a.move))tags.add('guard');
  if(SPEED.has(a.move))tags.add('speed');
  if(REDIRECT.has(a.move))tags.add('redirection');
  if(m.selfSwitch)tags.add('positioning');
  if(m.category==='Status'&&m.boosts&&Object.values(m.boosts).some(n=>n>0))tags.add('setup');
 }
 return tags;
}
function ordered(b,side,legal,lean=false){
 const set=new Set(legal);
 const result=new Map();
 for(const style of lean?['heuristic']:['heuristic','aggressive','defensive']){
  const ranked=rankPairs(b,b.sides[side],style).filter(r=>set.has(r.choice));
  result.set(style,ranked);
 }
 return result;
}
function replies(b,legal,lean=false){
 const styles=ordered(b,1,legal,lean),ranked=styles.get('heuristic'),out=[];
 const add=cmd=>{if(cmd&&!out.includes(cmd)&&out.length<(lean?5:6))out.push(cmd);};
 const tags=new Map();
 const classify=cmd=>{
  if(!lean)return classes(b,1,cmd);
  if(!tags.has(cmd))tags.set(cmd,classes(b,1,cmd));
  return tags.get(cmd);
 };
 const strip=cmd=>cmd.replace(/ mega(?:x|y)?(?=,|$)/g,'');
 // Reserve a paired transform/non-transform branch where the same moves
 // and targets are legal in both. Native execution resolves exact timing.
 const mega=ranked.find(r=>r.choice.includes(' mega')&&legal.includes(strip(r.choice)));
 if(mega){add(mega.choice);add(strip(mega.choice));}
 // Distinct entry denial, defense and switching receive explicit slots.
 // Fake Out is screened only with confirmed first-action eligibility.
 for(const tag of ['fresh-fakeout','guard','positioning']){
  if(!out.some(c=>classify(c).has(tag)))add(ranked.find(r=>classify(r.choice).has(tag))?.choice);
 }
 add(styles.get('defensive')?.[0]?.choice);add(styles.get('aggressive')?.[0]?.choice);
 for(const r of ranked)add(r.choice);
 if(!out.length)add(legal[0]);
 return out;
}
function chooseCandidate(candidates,results) {
 // Same production-style mean/worst blend (.65/.35); the utility is relative
 // heuristic state value, not calibrated win probability.
 return candidates.map((c,i)=>{
  const x=results.get(c.key);
  return {candidate:c,score:.65*x.reduce((s,v)=>s+v,0)/x.length+.35*Math.min(...x),evaluations:x.length,order:i};
 }).sort((a,b)=>b.score-a.score||a.order-b.order)[0];
}

function runPolicy(request,arm,emit=()=>{},options={}){
 if(['incremental','anytime'].includes(arm))arm='staged';
 if(!ARMS.includes(arm))throw Error('Unknown clock policy '+arm);
 const maxChoose=options.maxChoose??8192;
 if(!Number.isSafeInteger(maxChoose)||maxChoose<1)throw Error('Invalid Battle.choose ceiling');
 const lean=options.lean===true,stages=lean?LEAN_STAGES:STAGES;
 const started=performance.now(),proto=sim.Battle.prototype,original=proto.choose;
 const limit=Error('equal simulated decision ceiling');
 let nodes=0,phase='setup',phaseTime=started,best=null;
 const stats={arm,profile:lean?'lean':'expanded',maxChoose,phases:{},worlds:request?.scenarios?.length||0,completed_batches:[],
  completed_transitions:0,attempted_transitions:0,discarded_batch:false};
 const roots=[];
 const phases=()=>({...stats.phases,[phase]:{...(stats.phases[phase]||{}),
  ms:(stats.phases[phase]?.ms||0)+performance.now()-phaseTime}});
 const mark=next=>{
  const current=stats.phases[phase]||={nodes:0,ms:0};
  current.ms+=performance.now()-phaseTime;phase=next;phaseTime=performance.now();
 };
 const statsSnapshot=()=>structuredClone({...stats,phases:phases()});
 function publish(actions,stage,more={}){
  if(!Array.isArray(actions)||!actions.length)throw Error('No supported joint actions');
  // Each milestone owns its data: later refinement cannot mutate an earlier
  // message while the external clock watchdog retains it.
  const row={actions:structuredClone(actions),stage,nodes,ms:performance.now()-started,...more,stats:statsSnapshot()};
  best=row;emit(structuredClone(row));return row;
 }
 function finish(complete,reason=null){
  const common={nodes,ms:performance.now()-started,complete,reason,stats:statsSnapshot()};
  return best?{...best,...common,milestone_nodes:best.nodes,milestone_ms:best.ms}:
   {...common,error:reason||'no joint recommendation'};
 }
 if(!request?.joint)return finish(false,'nonjoint gate');
 if(!Array.isArray(request.scenarios)||!request.scenarios.length)return finish(false,'no production world');
 const {scenarios,ledger={}}=request;
 proto.choose=function(...args){
  if(nodes>=maxChoose)throw limit;
  nodes++;(stats.phases[phase]||={nodes:0,ms:0}).nodes++;
  options.onNode?.();
  return original.apply(this,args);
 };
 try{
  mark('reconstruct-worlds');
  for(let i=0;i<scenarios.length;i++)roots.push(createPosition(owner,scenarios[i],ledger,i));
  const legal=roots.map((b,i)=>new Set(usable(b,0,scenarios[i])));
  stats.own_legal=legal.map(s=>s.size);
  // Intersect by action identity and remap to each world's own move order.
  // Never send slot-number commands from one hypothetical world into another.
  const common=new Map();
  for(const cmd of legal[0]){
   const actions=details(roots[0],0,cmd);
   if(!actions.length)continue;
   const mapped=roots.map(b=>realCommand(b.p1,actions));
   if(mapped.every((c,i)=>legal[i].has(c))){
    const k=key(actions);if(!common.has(k))common.set(k,{key:k,actions,commands:mapped});
   }
  }
  stats.jointly_legal=common.size;
  if(!common.size)throw Error('no common legal action across production worlds');
  const firstCommand=new Map([...common.values()].map(c=>[c.commands[0],c]));
  mark('actor-seed');
  const actorRanks=[...manual.actionWeights(owner,roots[0], [...firstCommand.keys()],ledger)]
   .sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  const actor=firstCommand.get(actorRanks[0]?.[0]);
  if(!actor)throw Error('no supported shared actor action');
  publish(actor.actions,'actor',{policy:true,worldsValidated:roots.length});

  mark('proposals');
  const candidates=[actor],seen=new Set([actor.key]);
  const add=cmd=>{const c=firstCommand.get(cmd);if(c&&!seen.has(c.key)){candidates.push(c);seen.add(c.key);}};
  const ranked=ordered(roots[0],0,[...firstCommand.keys()],lean);
  const byRank=ranked.get('heuristic'), ownClasses=new Map();
  const classify=cmd=>{
   if(!lean)return classes(roots[0],0,cmd);
   if(!ownClasses.has(cmd))ownClasses.set(cmd,classes(roots[0],0,cmd));
   return ownClasses.get(cmd);
  };
  for(const tag of ['priority','ordinary','guard','positioning','speed','redirection','setup']){
   if(candidates.some(c=>classify(c.commands[0]).has(tag)))continue;
   add(byRank.find(r=>classify(r.choice).has(tag))?.choice);
   if(candidates.length>=stages.at(-1).candidates)break;
  }
  for(const style of ['heuristic','defensive','aggressive'])add(ranked.get(style)?.find(r=>!seen.has(firstCommand.get(r.choice).key))?.choice);
  for(const [cmd] of actorRanks)if(candidates.length<stages.at(-1).candidates)add(cmd);
  for(const r of byRank)if(candidates.length<stages.at(-1).candidates)add(r.choice);
  const plan=candidates.slice(0,stages.at(-1).candidates);
  stats.proposed=plan.length;stats.pruned=common.size-plan.length;
  const replySets=roots.map((b,i)=>replies(b,usable(b,1,scenarios[i]),lean));
  stats.foe_replies=replySets.map(r=>r.length);
  stats.reply_classes=replySets.map((rs,i)=>rs.map(c=>[...classes(roots[i],1,c)]));
  stats.candidate_classes=plan.map(c=>[...classes(roots[0],0,c.commands[0])]);
  stats.reply_source=lean?'distinct heuristic and reserved tactical replies per world; no calibrated response probabilities':'distinct heuristic/aggressive/defensive and tactical replies in each forecast world; no calibrated response probabilities';
  const cache=new Map();
  const starts=roots.map((b,i)=>value(b,scenarios[i].known_four));
  for(const config of stages){
   const rows=plan.slice(0,config.candidates);
   const grid=[];
   for(let i=0;i<roots.length;i++)for(let j=0;j<Math.min(config.replies,replySets[i].length);j++)
    for(let sample=0;sample<config.samples;sample++)grid.push([i,j,sample]);
   mark(config.stage);
   const results=new Map();let simulated=0;
   // A stage is indivisible: even a fully evaluated challenger cannot replace
   // the incumbent until every candidate has exactly the same world/reply/seed
   // cells. Reuse common cells from earlier completed groups.
   for(const c of rows){
    const values=[];
    for(const [i,j,sample] of grid){
     const k=JSON.stringify([c.key,i,j,sample]);
     if(!cache.has(k)){
      const b=roots[i];
      b.prng=new sim.PRNG(seed(i,sample));
      stats.attempted_transitions++;
      const work=owner.advanceBattle(b,[c.commands[i],replySets[i][j]]);
      try{
       const score=value(work,scenarios[i].known_four)-starts[i];
       if(!Number.isFinite(score))throw Error('nonfinite simulated state utility');
       cache.set(k,score);stats.completed_transitions++;simulated++;
      }finally{work.destroy();}
     }
     values.push(cache.get(k));
    }
    results.set(c.key,values);
   }
   const choice=chooseCandidate(rows,results);
   stats.completed_batches.push({stage:config.stage,candidates:rows.length,cells_per_candidate:grid.length,
    total_cells:rows.length*grid.length,new_transitions:simulated,nodes});
   publish(choice.candidate.actions,config.stage,{policy:true,worldsValidated:roots.length,
    score:choice.score,comparableCells:choice.evaluations,comparedCandidates:rows.length,
    utility:'production board-value delta; robust mean/worst across common sampled replies and worlds'});
  }
  return finish(true);
 }catch(e){
  if(['screened','refined'].includes(phase))stats.discarded_batch=true;
  return finish(false,e===limit?'budget':String(e.message||e));
 }finally{
  proto.choose=original;
  for(const b of roots)b.destroy();
 }
}
module.exports={runPolicy,ARMS,STAGES,LEAN_STAGES,replies,usable,classes};
