'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {verifySaved}=require('../../tools/clock_rain_diagnosis.cjs');
test('saved development rain diagnosis verifies terminal outcomes on the same reply set',()=>{
 const r=verifySaved();
 assert.equal(r.artifact_sha256,'7e681f5d6be9cdbb4d56c5e666c9568e4648bf2a245a6122f728f4be6d8cc094');
 assert.equal(r.verified_terminal_continuations,144);
 assert.deepEqual(r.reply_counts,{all:24,plausible:15,screened:8});
 const [guard,sludge,giga]=r.candidates;
 assert.ok(guard.immediate_screened>sludge.immediate_screened&&guard.immediate_screened>giga.immediate_screened);
 assert.ok(guard.terminal_same_screen<sludge.terminal_same_screen&&guard.terminal_same_screen<giga.terminal_same_screen);
});

test('saved-only verification cannot be mistaken for a rerun on changed runtime source',()=>{
 const saved=verifySaved();
 if(saved.current_source_matches){
  assert.equal(saved.historical_source_status,'current_source_exact');
 }else{
  assert.ok(['historical_git_source_exact','recorded_frozen_hash_only'].includes(saved.historical_source_status));
  assert.throws(()=>verifySaved(undefined,{requireCurrentSource:true}),/Rerun requires the exact frozen source/);
 }
});
