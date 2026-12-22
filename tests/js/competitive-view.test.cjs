'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readPublic}=require('../../tools/bench_public_view.cjs');
test('public projection never sees the private future bench, move or item',()=>{
 const prefix=['|switch|p2a: Fish|Dondozo, L50|100/100','|turn|1','|move|p2a: Fish|Protect|p2a: Fish'];
 const a=readPublic(prefix,0);
 assert.deepEqual(Object.keys(a.records),['dondozo']);assert.deepEqual(a.records.dondozo.moves,['protect']);
 assert.equal(a.records.dondozo.item,undefined);assert.equal(a.records.dondozo.ability,undefined);
 const b=readPublic([...prefix,'|switch|p2a: Four|Tatsugiri, L50|64/100','|-item|p2a: Four|Sitrus Berry'],0);
 assert.equal(b.records.tatsugiri.item,'sitrusberry');assert.equal(b.records.tatsugiri.hp,.64);
 assert.equal(a.records.tatsugiri,undefined);
});
test('field timers use visible start not true extender; setup is side scoped',()=>{
 const a=readPublic(['|turn|2','|-sidestart|p1: Opponent|move: Light Screen',
  '|-weather|RainDance','|turn|3','|-weather|RainDance|[upkeep]'],1);
 assert.deepEqual(a.field.weather.remaining,[4,7]);assert.deepEqual(a.sides.opponent.lightscreen.remaining,[4,7]);
 assert.equal(a.sides.own.lightscreen,undefined);
});
