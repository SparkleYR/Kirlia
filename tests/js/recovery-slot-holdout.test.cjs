'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {plan,key,validateJournal,CORES}=require('../../tools/recovery_slot_holdout.cjs');
test('192 paired cells and fixed roster-to-core assignment across all arms',()=>{
 const p=plan();assert.equal(p.length,192);assert.equal(new Set(p.map(key)).size,192);
 for(const c of CORES)assert.equal(p.filter(x=>x.core===c).length,48);
 for(let i=0;i<p.length;i+=4){const q=p.slice(i,i+4);assert.equal(new Set(q.map(r=>r.arm)).size,4);for(const k of ['roster','seed','role','bring','core'])assert.equal(new Set(q.map(r=>r[k])).size,1);}
});
test('journal permits only legal-timed computed mapping witness for candidate',()=>{
 const d={revision:1,decision_budget_ms:3000,native_ceiling:480,native_calls:2,first_valid_ms:1,final_ms:2,generic_fallback:false,slot_remap_eligible:true,slot_remap_seed_rows:1,slot_remap_selected:true};
 const r={steps:[{phase:['teampreview','teampreview'],commands:['team 1234','team 1256']},{phase:['move','move'],commands:['pass, move 1','move 1']}],offline_policy:{controller:'public-actor',side:'trainer',decisions:[d]}};
 const c={role:'trainer',arm:'remap-actor'};assert.equal(validateJournal(r,c).length,1);
 assert.throws(()=>validateJournal(r,{...c,arm:'stock-actor'}),/Stock/);
 d.slot_remap_seed_rows=0;assert.throws(()=>validateJournal(r,c),/witness/);
 d.slot_remap_seed_rows=1;d.first_valid_ms=3000;d.final_ms=3001;assert.throws(()=>validateJournal(r,c),/integrity/);
});
