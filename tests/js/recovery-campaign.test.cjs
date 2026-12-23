'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib'),crypto=require('node:crypto');
const {plan,cellKey,mapLegacy,compact}=require('../../tools/recovery_campaign.cjs'),{key}=require('../../tools/recovery_actions.cjs');
const meta=require('../fixtures/competitive/md-recovery-panel-v1.json');
test('sealed public team fixture and prospective complete balanced matrix',()=>{
 const raw=zlib.gunzipSync(fs.readFileSync('tests/fixtures/competitive/md-recovery-panel-v1.json.gz'));assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),meta.sha256);
 const panel=JSON.parse(raw),rows=plan();assert.equal(panel.rosters.length,18);assert.equal(rows.length,1296);assert.equal(new Set(rows.map(cellKey)).size,1296);
 assert.equal(rows.filter(x=>x.deadline===3000).length,864);assert.equal(rows.filter(x=>x.deadline===18000).length,432);
 for(const r of meta.rosters)for(const d of [3000,18000])for(const seat of [1,2])for(const seed of [27449,28901]){
  const x=rows.filter(x=>x.roster===r.id&&x.deadline===d&&x.seed===seed&&x.seat===seat);assert.equal(x.length,d===3000?12:6);
  assert.equal(new Set(x.map(x=>x.lead)).size,1);assert.equal(new Set(x.map(x=>x.own_order)).size,1);
  assert.equal(new Set(x.map(x=>x.reference)).size,d===3000?2:1);
 }
 assert(Object.values(meta.tags).every(n=>n>=2));
});
test('legacy mapping uses semantic public menu, never opposing native side',()=>{
 const a=[{slot:0,actor:'rillaboom',kind:'move',move:'woodhammer',target:'primarina',target_side:'foe',mega:null}];
 const own={active:[{species:{id:'rillaboom'},fainted:false}]};Object.defineProperty(own,'foe',{get(){throw Error('private enemy side');}});
 const m=new Map([[key(a),'move 1 1']]);
 assert.equal(mapLegacy(own,m,[{actor:'rillaboom',move:'woodhammer',target:'primarina',target_side:'foe'}]),'move 1 1');
 assert.equal(mapLegacy(own,m,[{actor:'rillaboom',move:'woodhammer',target:'zoroark',target_side:'foe'}]),null);
});
test('archive compaction reports timing but never arbitrary private fields',()=>{
 const r=compact({native_calls:2,reason:'error with private raw path',stage:'actor',phase_ms:{projection:2,raw:'private'},team:{secret:1}});
 assert.equal(r.native_calls,2);assert.match(r.reason,/^other-/);assert.deepEqual(r.phase_ms,{projection:2});assert.equal(r.team,undefined);
});
