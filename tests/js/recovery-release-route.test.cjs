'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parse,run}=require('../../tools/offline_arena.cjs');
const stock=require('../../tools/recovery_actor.cjs'),guarded=require('../../tools/recovery_slot_remap_bot.cjs');
test('actual shipped arena routes only the public actor through verified lone-survivor repair',async()=>{
 const a=stock.start,b=guarded.start,chosen=[];
 try{
  stock.start=async()=>{chosen.push('stock');throw Error('observed-stock-start');};
  guarded.start=async()=>{chosen.push('guarded');throw Error('observed-guarded-start');};
  await assert.rejects(run(parse(['--self-play','--actor','--bot-side','trainer'])),/observed-guarded-start/);
  await assert.rejects(run(parse(['--self-play','--actor-first','--models','unused-model','--database','unused-db'])),/observed-stock-start/);
  assert.deepEqual(chosen,['guarded','stock']);
 }finally{stock.start=a;guarded.start=b;}
});
