'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {cfg,chooseIndices,candidates,probe}=require('../../tools/tournament_endgame_sensitivity.cjs');
const primary=require('../../tools/tournament_endgame.cjs');
const {ours,owner}=require('../../tools/strategy_eval.cjs');
test('terminal tie-break stays inside terminal maxima; not a preference for arbitrary all-loss first command',()=>{
 assert.deepEqual(chooseIndices([-1,-1,-1],[0,1,.2]),{first:0,preserved:1,tied:3});
 assert.deepEqual(chooseIndices([1,-1,1],[.1,999,.2]),{first:0,preserved:2,tied:2});
 assert.deepEqual(chooseIndices([1,0,-1],[-20,20,30]),{first:0,preserved:0,tied:1});
});
test('probe and held seed disjoint, and selected candidate set legal in reached simulator state',()=>{
 const prior=[...primary.cfg.discovery,...primary.cfg.evaluate,...primary.cfg.train];
 for(const k of ['discovery','probe','train','evaluate'])for(const seed of cfg[k])assert.ok(!prior.includes(seed));
 assert.ok(Math.max(...cfg.train)+cfg.cap*19<Math.min(...cfg.probe));
 const b=primary.discover({team:ours,lead:'3614'},1,primary.cfg.discovery[0]);
 try{
 const a=candidates(b,0,cfg.rows),r=candidates(b,1,cfg.replies);assert.ok(a.length>1&&a.length<=cfg.rows);
 assert.ok(a.every(c=>owner.legal(b,0).includes(c)));assert.ok(r.every(c=>owner.legal(b,1).includes(c)));
 const p=probe(b,0,a,r);assert.equal(typeof p.separated,'boolean');assert.ok(p.samples>0);
 }finally{b?.destroy()}
});
