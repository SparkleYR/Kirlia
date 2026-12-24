'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {owner}=require('../../tools/strategy_eval.cjs');
const {position}=require('../../tools/endgame_guidance_fixtures.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {timed,attack,repeat}=require('../../tools/practice_guard_cases.cjs');
const {nominees,guardRace}=require('../../tools/practice_guard_terminal.cjs');
const {nativeLegal}=require('../../tools/practice_progress_policy.cjs');
const {parse}=require('../../tools/offline_arena.cjs');
function battle(f){const {scenario,ledger}=position(owner,f);return createPosition(owner,scenario,ledger);}
function step(b,c,d){assert.ok(b.choose('p1',c));assert.ok(b.choose('p2',d));}
for(const f of timed)test(f.id+': fresh joint Protect preserves both for an actual winning attack after speed control expires',()=>{
 const a=battle(f),b=battle(f);try{
  const guard='move 2, move 2',hit='move 1 1, move 1 2',spread='move 1, move 1';
  assert.ok(nominees(a,hit).includes(guard));assert.ok(nativeLegal(a,0).includes(guard));
  step(a,guard,spread);assert.equal(a.ended,false);
  assert.ok(a.p1.active.every(m=>m.volatiles.stall.counter===3)); // separate first Protects, no shared chain
  assert.equal(a.p2.sideConditions.tailwind,undefined);assert.equal(a.field.pseudoWeather.trickroom,undefined);
  step(a,hit,spread);assert.equal(a.winner,a.p1.name);
  step(b,hit,spread);assert.equal(b.winner,b.p2.name);
 }finally{a.destroy();b.destroy();}
});
test('1v2: if poison will end this turn, even a successful repeat Protect loses; damaging both wins',()=>{
 const a=battle(attack),b=battle(attack),guard='move 2, pass',hit='move 1, pass',foe='move 1 1, move 1 1';
 try{
  assert.ok(nominees(a,guard).includes(hit));
  const orig=a.randomChance.bind(a),rolls=[];
  a.randomChance=(n,d)=>{if(n===1&&d===3){rolls.push([n,d]);return true;}return orig(n,d);};
  step(a,guard,foe);assert.deepEqual(rolls,[[1,3]]);assert.equal(a.winner,a.p2.name);
  step(b,hit,foe);assert.equal(b.winner,b.p1.name);
 }finally{a.destroy();b.destroy();}
});
test('1v2: genuine repeat Protect gamble under last Tailwind turn retains both native branches',()=>{
 const guard='move 2, pass',hit='move 1, pass',foe='move 1 1, move 1 1';
 for(const success of [true,false]){
  const b=battle(repeat);try{
   assert.ok(nativeLegal(b,0).includes(guard));assert.ok(nominees(b,hit).includes(guard));
   const orig=b.randomChance.bind(b),rolls=[];
   b.randomChance=(n,d)=>{if(n===1&&d===3){rolls.push([n,d]);return success;}return orig(n,d);};
   step(b,guard,foe);assert.deepEqual(rolls,[[1,3]]);
   if(success){assert.ok(!b.ended);step(b,hit,foe);}
   assert.equal(b.winner,success?b.p1.name:b.p2.name);
  }finally{b.destroy();}
 }
});
test('sampled repeat comparison keeps the anchor after an adverse or incomplete paired confirmation',()=>{
 const b=battle(repeat);
 try{
  const rows=['move 1, pass','move 2, pass'];
  for(const terminal of [0,null]){
   let n=0;
   const r=guardRace(rows,rows[0],(row,lane)=>{
    n++;if(n<=16)return Number(row===rows[1]); // discovery favors alternative
    return row===rows[0]?1:terminal;
   },b);
   assert.equal(r.best,rows[0]);assert.equal(r.confirmed,1);
  }
 }finally{b.destroy();}
});
test('terminal guard experiment is opt-in, mutually exclusive with other policies',()=>{
 assert.ok(!parse([])['guard-challenger']);
 assert.equal(parse(['--guard-challenger','--self-play','--bot-side','trainer'])['guard-challenger'],true);
 assert.throws(()=>parse(['--actor','--guard-challenger']),/single offline policy/);
});
test('an ambiguous clock or ordinary attack does not dispatch an optional verifier',()=>{
 const {relevant,runPolicy}=require('../../tools/practice_guard_terminal.cjs');
 for(const remaining of [[1,4],[1,2],null]){
  const req={ledger:{field:{trickroom:{remaining}}},incumbent:[{move:'protect'}]};
  assert.equal(relevant(req,req.incumbent),false);
  assert.equal(runPolicy(req,'winpath-verify',()=>assert.fail('no update')).nodes,0);
 }
 assert.equal(relevant({ledger:{}},[{move:'earthpower'}]),false);
 assert.equal(relevant({ledger:{}},[{move:'protect'}]),true);
});
