'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../../tools/oracle_development_v2.cjs');
const {owner,sim,step}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {snapshot,load,decide}=require('../../tools/oracle_teacher_v2.cjs');
const {stream}=require('../../src/python/kirlia/simulator/md_actions.cjs');
const mk=(species,ability,moves)=>({species,ability,moves,nature:'Serious',evs:{hp:2,spa:32,spe:32}});
function residual(chain=0,poison=true){
 const scenario={own:[mk('heatran','flashfire',['protect','earthpower'])],opponent:[mk('froslass','cursedbody',['shadowball'])],allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:true}};
 const ledger={turn:6,field:{},sides:{},pokemon:{own:{heatran:{hp:.005,active_turns:2,...(chain?{protected_turn:5,protect_chain:chain}:{})}},opponent:{froslass:{hp:.1,...(poison?{status:'psn'}:{}),active_turns:2}}}};
 return createPosition(owner,scenario,ledger);
}
function args(anchor,n=200){return {seed:241711,mode:'robust',deadline:performance.now()+60000,maxTransitions:n,maxNativeCalls:2*n,actorChoice:anchor};}
test('full builds retained while exact episode RNG/seed and initial inputs are unavailable to policy',()=>{
 const {b}=create(0,0);
 try{
  const menu=arenaLegal(owner,b,0);assert.equal(menu.length,360);
  const v1=snapshot(b),old=b.prng.getSeed;b.prng.getSeed=()=>{throw Error('forbidden game RNG');};
  b.inputLog.push('future-secret-token');const clean=snapshot(b);assert.equal(v1,clean);assert.ok(!clean.includes('future-secret-token'));
  const c1=load(clean,3),c2=load(clean,4);try{assert.deepEqual(c1.p2.pokemon.map(p=>[p.set.species,p.item,p.moves]),b.p2.pokemon.map(p=>[p.set.species,p.item,p.moves]));assert.notEqual(c1.prng.getSeed(),c2.prng.getSeed());}finally{c1.destroy();c2.destroy();}
  const r=decide(b,0,menu,args('team 1234',1));assert.equal(r.choice,'team 1234');assert.equal(r.completed_blocks,0);assert.ok(r.native_calls<=2);assert.equal(r.start_legal,360);assert.equal(r.opponent_legal,360);
  b.prng.getSeed=old;
 }finally{b.destroy();}
});
test('unresolved simultaneous command and midturn pending action cause abstention without inspection',()=>{
 const {b}=create(0,0);
 try{
  step(b,['team 1234','team 1234']);const legal=arenaLegal(owner,b,0),opp=arenaLegal(owner,b,1);
  b.queue.list.push({choice:'move',get move(){throw Error('secret');}});
  assert.equal(decide(b,0,legal,args(legal[0])).reason,'pending actions withheld');b.queue.list.pop();
  assert.ok(b.choose('p2',opp[0]));assert.equal(decide(b,0,legal,args(legal[0])).reason,'pending actions withheld');
 }finally{b.destroy();}
});
test('terminal rewards only, incomplete blocks excluded, same terminal evidence under both objectives; no mutation',()=>{
 const b=residual();
 try{
  const legal=arenaLegal(owner,b,0),anchor=legal.find(c=>c.startsWith('move 2 1')),s=snapshot(b);
  const a=decide(b,0,legal,args(anchor)),z=decide(b,0,legal,{...args(anchor),mode:'empirical'});assert.equal(s,snapshot(b));assert.deepEqual(a.grid,z.grid);
  assert.ok(a.grid.every(g=>g.length===a.completed_blocks&&g.every(v=>[0,.5,1].includes(v))));
  assert.ok(legal.includes(a.choice));assert.ok(a.completed_blocks>=2);
  const truncated=decide(b,0,legal,args(anchor,1));assert.equal(truncated.choice,anchor);assert.equal(truncated.completed_blocks,0);
 }finally{b.destroy();}
});
module.exports={residual};
