'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {eligible,race,runPolicy}=require('../../tools/practice_winpath_policy.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {owner}=require('../../tools/strategy_eval.cjs');
const {actions,privateWorldBoard}=require('../../tools/recovery_actions.cjs');
const make=(species,ability,moves,nature='Adamant')=>({species,ability,moves,nature,evs:{atk:32,spe:32,hp:2}});
function testData(){
 const s={own:[make('sneasler','unburden',['protect','closecombat'],'Jolly')],opponent:[make('heatran','flashfire',['flashcannon'],'Modest')],
  allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:true}};
 const ledger={turn:7,field:{},sides:{},pokemon:{own:{sneasler:{hp:.005,status:'psn',active_turns:4,protected_turn:6,protect_chain:1}},
  opponent:{heatran:{hp:.12,active_turns:2}}}};
 const req={joint:true,scenarios:[s],ledger},b=createPosition(owner,s,ledger);
 try{
  req.incumbent=actions(b.p1,'move 1, pass',privateWorldBoard(b));assert.equal(b.p1.active[0].volatiles.stall.counter,3);
 }finally{b.destroy();}return req;
}
test('native completed outcomes reverse a losing passive move without using a move-name penalty',()=>{
 const r=runPolicy(testData(),'winpath-verify',()=>{},{maxChoose:480,softMs:3000});
 assert.equal(r.complete,true);assert.equal(r.progress.changed,true);assert.equal(r.actions[0].slate[0][0].move,'closecombat');
 assert.deepEqual(r.progress.baseline,[0,0,0]);assert.deepEqual(r.progress.alternative,[1,1,1]);
});
test('missing a fourth, missing actor, large or unsupported board cannot earn a terminal override',()=>{
 const req=testData();assert.ok(eligible(req));req.scenarios[0].known_four.opponent=false;assert.equal(eligible(req),false);
 req.scenarios[0].known_four.opponent=true;req.verification_unsupported=true;assert.equal(eligible(req),false);
 delete req.verification_unsupported;req.scenarios[0].bench={own:[{},{}],opponent:[{},{}]};assert.equal(eligible(req),false);
 req.scenarios[0].bench={};req.scenarios[0].own=[];assert.equal(eligible(req),false);
});
test('unresolved branches and delays do not get scored; opposite fresh lane vetoes apparent winning sample',()=>{
 const rows=['anchor','other'];
 assert.equal(race(rows,rows[0],()=>null).best,'anchor');
 assert.equal(race(rows,rows[0],()=>0).best,'anchor');
 let n=0;const r=race(rows,rows[0],()=>[0,1,0,1,1,0][n++]);assert.equal(r.best,'anchor');
 assert.equal(r.exit,'incomplete or adverse confirmation');
 let m=0;assert.equal(race(rows,rows[0],()=>[0,1,0,1,.5,null][m++]).best,'anchor');
});
test('zero budget, isolated node cap, and missing anchor emit no late or partial command',()=>{
 const req=testData();for(const options of [{maxChoose:480,softMs:0},{maxChoose:2,softMs:3000}]){
  const sent=[];let nodes=0;const r=runPolicy(req,'winpath-verify',x=>sent.push(x),{...options,onNode(){nodes++;}});
  assert.equal(r.complete,false);assert.ok(nodes<=options.maxChoose);assert.deepEqual(sent,[]);
 }
 req.incumbent[0].move='notknown';assert.equal(runPolicy(req,'winpath-verify',()=>{},{maxChoose:480,softMs:3000}).complete,false);
});
test('late, stale and unanchored verifier events never overwrite the streamed actor',async()=>{
 const {transport}=require('../../tools/practice_winpath_bot.cjs');
 for(const failure of ['stale','revision','incomplete','wrong-anchor','expired']){
  const req=testData(),anchor=req.incumbent;
  const actor={choice:'base',incumbent:{actions:[{slate:[anchor]}],complete:true},nodes_observed_at_cutoff:2};
  let current=true,delivered=[],tele={};
  const a={isCurrent:()=>current,async decide(args){args.onIncumbent({choice:'base'});return actor;}};
  const v={isCurrent:()=>current,async decide(args){
   if(failure==='stale')current=false;
   const compared=failure==='wrong-anchor'?[]:anchor;
   const payload=[{slate:[[{...anchor[0],move:'closecombat'}]],compared_against:compared}];
   const mapped=args.map(payload);
   if(mapped)args.onIncumbent({choice:mapped,state_revision:failure==='revision'?999:1,
    incumbent:{stage:'winpath-grid',complete:failure!=='incomplete'}});
   return {nodes_observed_at_cutoff:4};
  }};
  const now=performance.now();
  await transport(a,v,{available:true},tele).decide({stateRevision:1,request:req,deadlineAt:now+(failure==='expired'?100:3000),
   options:{maxChoose:480},map(raw){const x=raw?.[0]?.slate?.[0]?.[0];return x?.move==='protect'?'base':x?.move==='closecombat'?'alt':null;},onIncumbent:e=>delivered.push(e.choice)});
  assert.deepEqual(delivered,['base'],failure);
 }
});
test('broader menu covers legal offensive priority and a different ally move, while keeping the exact anchor first',()=>{
 const {broader}=require('../../tools/practice_winpath_breadth.cjs');
 const {focusCases}=require('../../tools/practice_winpath_positions.cjs'),{position}=require('../../tools/endgame_guidance_fixtures.cjs');
 const f=focusCases.find(f=>f.id==='endangered-priority'),{scenario,ledger}=position(owner,f,1),b=createPosition(owner,scenario,ledger);
 try{
  const anchor='move 2 2, move 2 1',rows=broader(b,anchor),legal=new Set(owner.legal(b,0));
  assert.equal(rows[0],anchor);assert.ok(rows.length<=8);assert.equal(new Set(rows).size,rows.length);assert.ok(rows.every(x=>legal.has(x)));
  const fast=rows.filter(c=>c.startsWith('move 1 '));assert.ok(fast.length>=2);
  assert.ok(new Set(fast.map(x=>x.split(', ')[1])).size>=2);
 }finally{b.destroy();}
});
test('synthetic priority reply is opponent-policy contingent: Fake Out may target either slot',()=>{
 const {focusCases}=require('../../tools/practice_winpath_positions.cjs'),{position}=require('../../tools/endgame_guidance_fixtures.cjs');
 const {rankPairs,seat}=require('../../tools/strategy_eval.cjs'),{command}=require('../../src/python/kirlia/simulator/md_actions.cjs');
 const {nativeLegal}=require('../../tools/practice_progress_policy.cjs');
 const {scenario,ledger}=position(owner,focusCases.find(f=>f.id==='endangered-priority'),1),b=createPosition(owner,scenario,ledger);
 try{
  assert.equal(b.field.weather,'snowscape');
  const legal=nativeLegal(b,1),rank=rankPairs(b,b.p2,'aggressive').find(x=>legal.includes(x.choice));
  const foe=seat(41479,1,'actor'),frozen=command(b,b.p2,foe.r,foe.style,foe.actor);
  const reply=c=>actions(b.p2,c,privateWorldBoard(b)).find(z=>z.move==='fakeout');
  assert.equal(reply(rank.choice).target,'rillaboom');
  assert.equal(reply(frozen).target,'sneasler');
 }finally{b.destroy();}
});
