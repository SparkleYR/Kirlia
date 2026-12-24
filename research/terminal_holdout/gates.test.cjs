'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{gate}=require('./gates.cjs');
const selection={selected:Array.from({length:24},(_,i)=>({event:'e'+i,organizer:'o'+i,identity:['s'+i],account:'p'+i}))};
const dev={status:'complete',planned:128,verified:128,actualChangedBoards:11,pairedGameDelta:2,extraGenericFallbackPP:0,criticalFailures:0,frozenCandidateSha256:'ab'.repeat(32)};
const board={status:'complete',planned:48,verified:48,changedBoards:10,pairedWinDeltaPP:5,lowerRosterIntervalPP:1,severePolicyRegression:false};
test('no synthetic substitution or empty evidence',()=>{assert.equal(gate({selection:{selected:[]}}).boardReady,false);assert.equal(gate({selection,dev:{...dev,extraGenericFallbackPP:undefined}}).boardReady,false);});
test('successful toy schema is not a release, and repeated organisers block study',()=>{assert.equal(gate({selection,dev,board}).wholeGameReady,true);const bad=structuredClone(selection);bad.selected[9].organizer=bad.selected[0].organizer;assert.equal(gate({selection:bad,dev,board}).boardReady,false);});
test('mere equal outcomes or first-stage surprises do not authorize whole campaign',()=>{assert.equal(gate({selection,dev:{...dev,pairedGameDelta:0},board}).wholeGameReady,false);assert.equal(gate({selection,dev,board:{...board,changedBoards:9}}).wholeGameReady,false);});
