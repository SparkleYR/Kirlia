'use strict';
// Run in the post-freeze patch checkout only; this witnesses a known limitation
// of the frozen teacher, NOT the deployed public actor or sealed campaign.
const test=require('node:test'),assert=require('node:assert/strict');
const {owner,sim,step}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {snapshot,load}=require('../../tools/oracle_teacher_v2.cjs'),x=require('./synthetic_rng_witness.json');
test('native mandatory-pass prefix accepts lone living slot B; genuine same-phase choice remains hidden',()=>{
 const b=new sim.Battle({formatid:owner.format().id,seed:x.first_rng,p1:{name:'A',team:structuredClone(x.teams[0])},p2:{name:'B',team:structuredClone(x.teams[1])}});try{
  for(const cs of x.steps){
   if(b.turn===4&&b.requestState==='move'){
    assert.equal(b.sides[0].choice.actions.length,1);
    assert.equal(!!(b.p1.active[0].fainted||b.p1.active[0].volatiles.commanding),true);
    const bytes=snapshot(b);assert.equal(typeof bytes,'string');
    assert.ok(JSON.parse(bytes).sides.every(s=>s.choice.actions.length===0));
    const c=load(bytes,17017);try{assert.deepEqual(arenaLegal(owner,c,0),arenaLegal(owner,b,0));}finally{c.destroy();}
    // The forced pass accounts for ONE prefilled slot, not the non-forced actor in B.
    assert.ok(b.choose('p1',cs[0]));assert.equal(snapshot(b),null);return;
   }
   step(b,cs);
  }throw Error('fixture missing witnessed state');
 }finally{b.destroy();}
});
