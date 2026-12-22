'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {config,hash,make}=require('../../tools/bench_endgame.cjs');
test('endgame manifest pins positions, disjoint RNGs and seat-swapped player mappings',()=>{
 const crypto=require('node:crypto');
 assert.equal(hash,crypto.createHash('sha256').update(JSON.stringify(config)).digest('hex'));
 assert.equal(config.train.filter(seed=>config.evaluate.includes(seed)).length,0);
 const dev=config.fixtures.filter(f=>f[1]==='development'), hold=config.fixtures.filter(f=>f[1]==='holdout');
 assert.ok(dev.length>=2 && hold.length>=4);
 assert.equal(new Set(config.fixtures.map(f=>f[0])).size,config.fixtures.length);
 for(const f of config.fixtures){
   const a=make(f,false),b=make(f,true);
   assert.deepEqual(a.scenario.own,b.scenario.opponent);
   assert.deepEqual(a.ledger.pokemon.own,b.ledger.pokemon.opponent);
 }
});

test('offline terminal review refuses an unobserved reserve or unknown four',()=>{
 const {reviewKnownEndgame}=require('../../tools/bench_endgame.cjs');
 assert.throws(()=>reviewKnownEndgame({scenario:{known_four:{own:true,opponent:false}}}),/both fours/);
 assert.throws(()=>reviewKnownEndgame({scenario:{known_four:{own:true,opponent:true},own:[],opponent:[]},ledger:{}}),/Unaccounted/);
});
