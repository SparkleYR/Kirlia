'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {one}=require('../../tools/speed_reply_retention.cjs');
test('lean and expanded replies are compared to an exhaustive, common-seed native reference',()=>{
 const r=one('scarf',1,0);
 assert.ok(r.eligible_positioning);assert.ok(r.legal>6);
 for(const [profile,max] of [['lean',5],['expanded',6]]){
  const p=r[profile];assert.ok(p.kept>0&&p.kept<=max);
  assert.ok(p.worst[0]<r.worst[0] || (p.worst[0]===r.worst[0]&&p.worst[1]<=r.worst[1]));
 }
});
