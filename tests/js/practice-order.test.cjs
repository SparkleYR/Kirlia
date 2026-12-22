'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {check,priorityControl,speedControl}=require('../../tools/practice_order.cjs');
const results=check();
const dragon=r=>r.moves.filter(x=>x[1]==='Dragon Claw').map(x=>x[0].split(':')[0]);
test('offline strict ordering flips only with an active fast item, outside paralysis and Trick Room',()=>{
 for(const id of ['ordinary','scarfInactive','scarfParalyzed','scarfRoom'])assert.deepEqual(dragon(results.speed[id]),['p1a','p2a'],id);
 assert.deepEqual(dragon(results.speed.scarf),['p2a','p1a']);
 assert.equal(results.speed.ordinary.speeds[0][0].speed,189);
 assert.ok(results.speed.ordinary.speeds[1][0].speed<189);
 assert.ok(results.speed.scarf.speeds[1][0].speed>189);
});
test('low-health priority attack executes in the terrain control, not against fresh Fake Out, and does not imply safety',()=>{
 const r=results.priority;
 const used=(id,move)=>r[id].moves.some(x=>x[1]===move);
 assert.ok(used('freshFakeOut','Fake Out'));
 assert.ok(!used('freshFakeOut','Grassy Glide'));
 assert.ok(used('expiredFakeOut','Grassy Glide'));
 assert.equal(r.expiredFakeOut.hp[1][0],0);
 assert.equal(r.expiredFakeOut.hp[0][0],0);
 assert.ok(!used('expiredNoGrass','Grassy Glide'));
 assert.ok(!used('expiredGround','High Horsepower'));
 assert.ok(used('guardedTarget','Grassy Glide'));
 assert.ok(r.guardedTarget.hp[1][0]>0);
 assert.ok(r.ownGuard.hp[0][0]>0);
});
test('surviving a fresh Fake Out still denies the priority attack; it need not be a knockout',()=>{
 const r=priorityControl({hp:.45});
 assert.ok(r.flinches.some(x=>x.includes('Rillaboom')));
 assert.ok(!r.moves.some(x=>x[1]==='Grassy Glide'));
});
