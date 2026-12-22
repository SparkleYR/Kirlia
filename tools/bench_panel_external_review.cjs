'use strict';
// Replay smoke: first-turn hypothetical own/foe sheets guessed from visible
// roster and pre-action public observations only. Execute labels AFTER search.
// Not an expert-policy accuracy test; players' hidden sets/Stat Points unknown.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {analyzeLive}=require('../src/python/kirlia/simulator/live-model.cjs');
const {readPublic,guess}=require('./bench_public_view.cjs');
const ROOT=path.resolve(__dirname,'..');
const manifest=JSON.parse(fs.readFileSync(path.join(ROOT,'tests/fixtures/competitive/md-external-smoke-20261222.json')));
const owner=new Simulator(path.join(ROOT,'out/engine/md/upstream'),manifest.metadata.format);
const dex=owner.sim.Dex.mod('champions');
const id=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
function predict(prefix,team){
 const own=readPublic(prefix,1),foe=readPublic(prefix,0);
 if(own.turn!==1||foe.turn!==1)throw Error('Expected a cutoff immediately before turn one actions');
 const slots=[own,foe].map(view=>Object.keys(view.slots).sort().map(k=>view.slots[k]).filter(m=>!view.records[m].fainted));
 for(const s of slots)if(s.length!==2)throw Error('Not a two-active initial decision');
 const players=[own,foe],sheets=players.map((view,i)=>slots[i].map(mon=>guess(dex,mon,view.records[mon],team['p'+(i+1)].map(id))));
 const pokemon={own:own.records,opponent:foe.records};
 for(const records of Object.values(pokemon))for(const r of Object.values(records))r.active_turns=0;
 const scenario={own:sheets[0],opponent:sheets[1],use_actor:true,known_four:{own:false,opponent:false},
   allow_mega:{own:!own.foeMega,opponent:!foe.foeMega}};
 const ledger={turn:1,pokemon,sides:foe.sides,field:foe.field};
 const start=performance.now(),proto=owner.sim.Battle.prototype,prior=proto.choose;
 let nodes=0;const limit=Error('simulated decision ceiling 8192');
 proto.choose=function(...args){if(++nodes>8192)throw limit;return prior.apply(this,args)};
 try{
   const result=analyzeLive(owner,{scenarios:[scenario],ledger,depth:1});
   if(!result.recommendations.length)throw Error('No joint recommendation');
   return {ms:performance.now()-start,simulated_choices:nodes,policy_active:result.policy?.active??false,
     initial:slots[0],opponent_initial:slots[1],
     screened_opponent_responses:result.scenarios.flatMap(world=>world.responses.map(r=>({scenario:world.index,
       actions:r.actions,relative_weight:r.relative_weight}))),
     assumed_own_moves:Object.fromEntries(sheets[0].map(s=>[s.species,s.moves])),
     assumed_foe:sheets[1].map(s=>({species:s.species,moves:s.moves,ability:s.ability,item:s.item})),
     top:result.recommendations.map(r=>r.actions.map(a=>({actor:a.actor,move:a.move||null,kind:a.kind||'move',switch_to:a.switch_to||null})))};
 } finally {proto.choose=prior;}
}
function actualExecution(suffix,initial){
 const labels=[],stopped=new Set(),recorded=new Set();
 for(const line of suffix){
   const [,kind,who,what]=line.split('|');
   if(kind==='turn')break;
   if(!/^p1[ab]:/.test(who||''))continue;
   const slot=who[2]==='a'?0:1,actor=initial[slot];
   // Ignore any later entrant's execution, called moves and actors who
   // switched/fainted. This is executed-action agreement, not chosen commands.
   if(['switch','drag','replace','faint'].includes(kind)){stopped.add(slot);continue;}
   if(kind==='move'&&!stopped.has(slot)&&!recorded.has(slot)&&!line.includes('|[from]')){
     recorded.add(slot);labels.push({actor,move:id(what)});
   }
 }
 return labels;
}
function observedOpponent(suffix,initial){
 const labels=[],recorded=new Set(),fainted=new Set();let started=false;
 for(const line of suffix){
   const [,kind,who,what]=line.split('|');
   if(kind==='turn')break;
   const actionStarted=kind==='move';
   if(/^p2[ab]:/.test(who||'')){
     const slot=who[2]==='a'?0:1,actor=initial[slot];
     if(kind==='faint')fainted.add(slot);
     if(kind==='switch'||kind==='drag'||kind==='replace'){
       // A turn-one manual switch occurs before any execution. Later
       // replacements, pivots, and forced changes are not chosen switches.
       const manual=kind==='switch'&&!started&&!fainted.has(slot)&&!line.includes('|[from]');
       if(!recorded.has(slot)&&manual){
         labels.push({actor,kind:'switch',switch_to:id(what.split(',')[0])});
         recorded.add(slot);
       } else {
         labels.push({actor,kind:'unlabelled_switch',switch_to:id(what.split(',')[0])});
         recorded.add(slot);
       }
     }
     if(kind==='move'&&!recorded.has(slot)&&!fainted.has(slot)&&!line.includes('|[from]')){
       labels.push({actor,kind:'move',move:id(what)});recorded.add(slot);
     }
   }
   if(actionStarted)started=true;
 }
 return labels;
}
function grade(prediction,actual){
 const labels=actual.map(a=>{
   const matched=top=>top.some(r=>r.actor===a.actor&&a.move===r.move);
   return {...a,in_assumed_moves:prediction.assumed_own_moves[a.actor]?.includes(a.move)??false,
     top1:matched(prediction.top[0]),top3:prediction.top.some(matched)};
 });
 return labels;
}
if(require.main===module){
 for(const g of manifest.games){
   try{
     const replay=JSON.parse(execFileSync('curl',['-fsSL','--max-time','15',g.source],{encoding:'utf8',maxBuffer:8*1024*1024}));
     if(replay.formatid!==manifest.metadata.format||sha(replay.log)!==g.public_log_sha256)throw Error('Replay changed from frozen public record');
     const lines=replay.log.split('\n'),i=lines.findIndex(line=>line==='|turn|1');
     if(i<0)throw Error('Missing first turn boundary');
     // Build predictions using a new array with NO access to suffix.
     const prediction=predict(lines.slice(0,i+1),g.teams);
     const actual=actualExecution(lines.slice(i+1),prediction.initial);
     console.log(JSON.stringify({id:g.id,...prediction,actual:grade(prediction,actual),observed_opponent:observedOpponent(lines.slice(i+1),prediction.opponent_initial),unlabelled_initial:2-actual.length}));
   }catch(e){console.log(JSON.stringify({id:g.id,error:String(e.message)}));}
 }
}
module.exports={predict,actualExecution,observedOpponent,grade};
