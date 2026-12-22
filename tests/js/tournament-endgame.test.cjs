'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ours}=require('../../tools/strategy_eval.cjs');
const {cfg,discover,rollout,scoreCells,select}=require('../../tools/tournament_endgame.cjs');
test('reached endgame has real preceding moves, deterministic replay and disjoint seed partitions',()=>{
 const b=discover({team:ours,lead:'3614'},1,cfg.discovery[0]),c=discover({team:ours,lead:'3614'},1,cfg.discovery[0]);
 try{
 assert.ok(b&&c&&b.turn>=4);
 assert.ok(b.log.some(l=>l.startsWith('|move|')));
 assert.deepEqual(b.log.filter(l=>!l.startsWith('|t:|')),c.log.filter(l=>!l.startsWith('|t:|')));
 assert.ok(b.sides.every(s=>s.pokemon.filter(m=>!m.fainted&&m.hp).length<=2));
 assert.ok(Math.max(...cfg.train)+cfg.cap*19<Math.min(...cfg.discovery));
 assert.ok(Math.max(...cfg.discovery)<Math.min(...cfg.evaluate));
 const chosen=select(b,0,'terminal',(()=>{let i=0;return()=>i+=cfg.deadline+1})());
 assert.equal(chosen.valid,false);assert.equal(chosen.cutoff,true);assert.equal(chosen.nodes,0);
 }finally{b?.destroy();c?.destroy()}
});
test('opponent-aware aggregate penalizes a bad reply rather than just choosing high mean',()=>{
 assert.ok(scoreCells([[1,1],[-1,-1]])<scoreCells([[0,0],[0,0]]));
});
