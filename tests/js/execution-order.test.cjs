'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {check,selectedOrder}=require('../../tools/audit_execution_order.cjs');

test('offline synthetic ordering distinguishes Mega speed, priority, Trick Room and item activation',()=>{
 const r=check(), f=r.first, t=r.fifth;
 const first=x=>selectedOrder(x,['Helping Hand','Dragon Claw','Dragon Energy']);
 const fifth=x=>selectedOrder(x,['Iron Head','Moonblast','Knock Off']);
 assert.equal(r.priority.helpinghand,5);
 for(const m of ['dragonenergy','dragonclaw','ironhead','moonblast','knockoff'])assert.equal(r.priority[m],0);
 for(const i of [0,1,3,4,6,9])assert.deepEqual(first(f[i]),['Helping Hand','Dragon Claw']);
 for(const i of [2,5,8])assert.deepEqual(first(f[i]),['Helping Hand','Dragon Energy']);
 assert.equal(f[5].after.find(m=>m.species==='salamencemega').speed,167);
 assert.equal(f[8].after.find(m=>m.species==='salamencemega').speed,189);
 assert.equal(f[9].stats.find(m=>m.species==='regidrago').item,'');
 for(const id of ['base','tr1','noSand','moldBreaker','sandForce','sandRushSlowDrill','paralyzedDrill'])
   assert.deepEqual(fifth(t[id]),['Moonblast','Knock Off','Iron Head'],id);
 assert.ok(t.tr1.events.includes('|-fieldend|move: Trick Room'));
 assert.deepEqual(fifth(t.noTr),['Iron Head','Knock Off','Moonblast']);
 for(const id of ['noTrSlowTtar','slowDrill','slowDrillBoostedDown','slowDrillUnboosted'])
   assert.deepEqual(fifth(t[id]),['Iron Head','Moonblast','Knock Off'],id);
 assert.equal(r.availability.quickclaw.isNonstandard,null);
 assert.equal(r.availability.ironball.isNonstandard,null);
 const proc=r.quickclaw.find(x=>x.activated), noProc=r.quickclaw.find(x=>!x.activated);
 assert.ok(proc.events.some(e=>e.includes('item: Quick Claw')));
 assert.deepEqual(fifth(proc),['Iron Head','Moonblast','Knock Off']);
 assert.deepEqual(fifth(noProc),['Moonblast','Knock Off','Iron Head']);
});
