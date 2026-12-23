'use strict';
// Separate direct native verification control added after the remap source
// freeze. Uses no forecast bundle, no timed game cohort, no hidden state.
const test=require('node:test'),assert=require('node:assert/strict');
const {owner}=require('../../tools/strategy_eval.cjs'),{createPosition}=require('../../src/python/kirlia/simulator/live-model.cjs');
const {runPolicy}=require('../../tools/recovery_actor_policy.cjs'),{plan,remapRow,inverseRow}=require('../../tools/recovery_slot_remap.cjs');
const row=(species,ability,moves)=>({species,ability,moves,evs:{hp:32,spa:32,spe:2},nature:'Serious',item:''});
test('actual native complete verification grid consumes inverse compact candidates and returns unique legal slot-B command',()=>{
 const i=row('incineroar','intimidate',['protect']),p=row('primarina','liquidvoice',['hypervoice','moonblast','haze','protect']);
 const w=row('whimsicott','prankster',['moonblast','protect']),s=row('staraptor','intimidate',['protect']);
 const ledger={turn:4,field:{},sides:{own:{},opponent:{}},pokemon:{own:{incineroar:{fainted:true,hp:0},primarina:{fainted:false,hp:1}},opponent:{whimsicott:{fainted:false,hp:1},staraptor:{fainted:true,hp:0}}}};
 const actual={own:[i,p],opponent:[w,s],bench:{own:[],opponent:[]},allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:true}};
 const sample={...actual,own:[p],opponent:[w]},req={joint:true,ledger,scenarios:[sample]};
 const publicBoard={active:{p1a:{species:'incineroar',hp:'0 fnt'},p1b:{species:'primarina',hp:'100/100'},p2a:{species:'whimsicott',hp:'100/100'},p2b:{species:'staraptor',hp:'0 fnt'}}};
 const b=createPosition(owner,actual,ledger);
 try{
  const legal=owner.legal(b,0),patch=plan(b.p1,legal,publicBoard);
  const seed=runPolicy(req,'recovery-seed',()=>{},{maxChoose:480,remainingMsAtDispatch:3000,softMs:2985});
  assert.equal(seed.complete,true);
  const actualCandidates=seed.actions[0].slate.map(r=>remapRow(r,patch,req)).filter(Boolean).slice(0,3);
  assert.ok(actualCandidates.length>=2);
  const multi={...req,scenarios:[sample,structuredClone(sample)]};
  multi.candidates=actualCandidates.map(c=>inverseRow(c.actions,patch,multi));
  assert.ok(multi.candidates.every(r=>r[0].slot===0));
  const compared=runPolicy(multi,'recovery-verify',()=>{},{maxChoose:480-seed.nodes,remainingMsAtDispatch:3000,softMs:2985});
  assert.equal(compared.complete,true);assert.equal(compared.stage,'verified-grid');assert.ok(compared.cells>0);
  assert.ok(seed.nodes+compared.nodes<=480);
  const corrected=remapRow(compared.actions[0].slate[0],patch,multi);
  assert.ok(corrected&&legal.includes(corrected.choice));assert.equal(corrected.actions[0].slot,1);
  assert.ok(actualCandidates.some(r=>r.choice===corrected.choice));
 }finally{b.destroy();}
});
