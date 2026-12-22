'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {pickFromForecast}=require('../../tools/bench_live_bundle_games.cjs');
test('actual production nonjoint gate never invokes any benchmark controller',()=>{
 for(const arm of ['actor','search-only','combined','independent'])
  assert.deepEqual(pickFromForecast({joint:false,scenarios:[]},arm),{error:'nonjoint gate',nodes:0,ms:0});
});
test('joint request without forecast worlds is withheld',()=>{
 assert.deepEqual(pickFromForecast({joint:true,scenarios:[]},'combined'),{error:'no production world',nodes:0,ms:0});
});
