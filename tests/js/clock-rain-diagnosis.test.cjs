'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {verifySaved}=require('../../tools/clock_rain_diagnosis.cjs');
test('saved development rain diagnosis verifies terminal outcomes on the same reply set',()=>{
 const r=verifySaved();
 assert.equal(r.verified_terminal_continuations,144);
 assert.deepEqual(r.reply_counts,{all:24,plausible:15,screened:8});
 const [guard,sludge,giga]=r.candidates;
 assert.ok(guard.immediate_screened>sludge.immediate_screened&&guard.immediate_screened>giga.immediate_screened);
 assert.ok(guard.terminal_same_screen<sludge.terminal_same_screen&&guard.terminal_same_screen<giga.terminal_same_screen);
});
