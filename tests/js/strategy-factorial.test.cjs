'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {previewInput,normalizePreview,choosePreview,variant,attachFingerprint,ROSTERS,ARMS,SEED,SEATS}=require('../../tools/bench_strategy_factorial.cjs');
const own=['A','B','C','D','E','F'].map(species=>({species,item:'Leftovers',ability:'Pressure',nature:'Serious',evs:{hp:32},moves:['Protect','Tackle','Growl','Rest'],secret:'never copy'}));
const foe=['one','two','three','four','five','six'];
test('preview receives only own public registration schema and opponent visible IDs',()=>{
 const input=previewInput(own,foe,'baseline','x');
 assert.deepEqual(Object.keys(input),['request_id','own','foe','arm']);
 assert.deepEqual(input.foe,foe);
 assert.deepEqual(Object.keys(input.own[0]),['species','item','ability','nature','evs','moves']);
 assert.equal(input.own[0].secret,undefined);
 assert.throws(()=>previewInput(own,foe.map(species=>({species,item:'hidden'})),'baseline','x'),/public enemy IDs/);
 assert.throws(()=>previewInput(own,[...foe.slice(0,5),'one'],'baseline','x'),/public enemy IDs/);
});
test('preview parent verifies ordered four and cannot map hidden or repeated IDs',()=>{
 assert.deepEqual(normalizePreview(own,['d','a','f','c']),{order:'4163',selected_four:['d','a','f','c'],selected_lead:['d','a']});
 for(const bad of [['a','a','b','c'],['a','b','c','hidden'],['a','b','c'],[1,2,3,4]])
  assert.equal(normalizePreview(own,bad),null);
});
test('world/preview treatments are a matched independent 2×2 crossing',()=>{
 assert.deepEqual(ARMS.map(variant),[{worlds:'reference',preview:'baseline'},{worlds:'risk',preview:'baseline'},
  {worlds:'reference',preview:'challenger'},{worlds:'risk',preview:'challenger'}]);
 assert.equal(ROSTERS.length*SEATS.length*ARMS.length,48);
 assert.equal(SEED,52997);
 assert.equal(new Set(ROSTERS).size,6);
});
test('world fingerprint is actual canonical world list, not arm metadata',()=>{
 const input={id:'ref',own_team:[{species:'x'}],opponent_preview:foe};
 const output={request:{ledger:{turn:2},scenarios:[{z:1,a:['x']}]},risk_world_selection:{status:'unchanged'}};
 const a=attachFingerprint(output,input);
 const b=attachFingerprint({request:{scenarios:[{a:['x'],z:1}],ledger:{turn:99}},risk_world_selection:{status:'replaced'}},{...input,id:'other'});
 assert.equal(a.world_context_sha256,b.world_context_sha256);
 assert.equal(a.world_variant_sha256,b.world_variant_sha256);
 assert.notEqual(a.world_variant_sha256,attachFingerprint({request:{scenarios:[{z:2,a:['x']}]}},input).world_variant_sha256);
});
test('preview hard deadline rejects a late valid final and shares deterministic fallback',async()=>{
 const valid={command:['d','a','f','c'],nodes:0,phase_ms:{total:1},candidate_count:4};
 const a=await choosePreview({requestUntil:async()=>valid},own,foe,'baseline','x',1000,8192);
 assert.equal(a.order,'4163');assert.equal(a.fallback,null);assert.equal(a.nodes,0);
 const b=await choosePreview({requestUntil:async()=>({...valid,command:['a','b','c','hidden']})},own,foe,'challenger','x',1000,8192);
 assert.equal(b.order,'1234');assert.equal(b.fallback,'preview-invalid');
 const c=await choosePreview({requestUntil:async()=>{await new Promise(r=>setTimeout(r,40));return valid;}},own,foe,'challenger','x',10,8192);
 assert.equal(c.order,'1234');assert.equal(c.fallback,'preview-clock');assert.equal(c.status,'late');
 assert.equal(a.preview_context_sha256,c.preview_context_sha256);
});
