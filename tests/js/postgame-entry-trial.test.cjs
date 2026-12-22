'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {correctEntry,schedule}=require('../../tools/bench_postgame_entry.cjs');
function sample(override={}){
 return {scenario:{opponent:[{species:'raichu'}]},
  ledger:{turn:5,pokemon:{own:{raichu:{active_turns:1}},opponent:{raichu:{entry:4,active_turns:1,moves:[],was_active:true,...override}}}}};
}
test('public entry challenger changes only confirmed previous-turn no-action entry of active foe',()=>{
 const x=sample(),y=correctEntry(x);
 assert.equal(y.count,1);assert.equal(y.sample.ledger.pokemon.opponent.raichu.active_turns,0);
 assert.equal(y.sample.ledger.pokemon.own.raichu.active_turns,1);assert.equal(x.ledger.pokemon.opponent.raichu.active_turns,1);
 for(const bad of [{last_move:'protect'},{moves:['protect']},{active_turns:2},{entry:3},{entry:undefined},{was_active:false},{fainted:true}]){
  const v=sample(bad);assert.deepEqual(correctEntry(v),{sample:v,count:0});
 }
});
test('contract covers both seats and both arms exactly once for each held-out roster',()=>{
 const c=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../fixtures/competitive/md-postgame-entry-clock-v1.json')));
 const seq=schedule(c);assert.equal(seq.length,16);
 assert.equal(new Set(seq.map(x=>JSON.stringify(x))).size,16);
 for(const r of c.rosters)for(const s of [1,2])assert.deepEqual(seq.filter(x=>x.roster===r&&x.seat===s).map(x=>x.arm).sort(),['entry','reference']);
});
