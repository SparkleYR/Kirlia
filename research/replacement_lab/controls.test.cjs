'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const {owner,ours,step}=require('../../tools/strategy_eval.cjs'),{packet}=require('./controller.cjs'),W=require('./known-worlds.cjs'),{hydrate,nativeCommand,runPolicy}=require('./switch-worlds.cjs'),{menu,native}=require('./trial.cjs');
const read=p=>JSON.parse(z.gunzipSync(fs.readFileSync(path.join(__dirname,p))));
function boardPick(ok){const all=read('event-first.json.gz').games;
 for(const g of all){const rec=g.records.find(r=>Boolean(r.publicRecord.completed)===ok);if(!rec)continue;
  const b=native(g.c);for(const xs of g.steps.slice(0,rec.phaseIndex))step(b,xs);
  return {b,c:g.c,orig:rec};}throw Error('no archived decision');}
function pack(b,c,r){return packet(b,c.seat,ours,7,menu(b,c.seat),r.publicRecord.stock);}
test('mutating secret rival item, EVs and unrevealed move menu does not change public replacement packet',()=>{
 const {b,c,orig}=boardPick(true);try{
  const p=pack(b,c,orig);assert(!p.reason,p.reason);for(const m of b.sides[1-c.seat].pokemon){m.item='choiceband';m.set.evs={atk:32,spe:32,hp:2};for(const q of m.moveSlots)q.pp=0;}
  // Preserve native legal list of our own forced decisions and do not expose their private mutated objects.
  const re=packet(b,c.seat,ours,7,orig.legal,orig.publicRecord.stock);assert.deepEqual(re,p);assert.ok(p.ctx.public_prefix.every(l=>!/^\|(request|split|choice)\|/.test(l)));
 }finally{b.destroy();}
});
test('publicly incomplete opposing four leaves stock untouched rather than accepting a supplied true-world sheet',()=>{
 const {b,c,orig}=boardPick(false);try{assert.match(pack(b,c,orig).reason,/not fully accounted/);}finally{b.destroy();}
});
test('public sampled worlds restore true native mandatory slots and apply both entrants exactly once',()=>{
 const {b,c,orig}=boardPick(true);try{
  const q=pack(b,c,orig),v=W.buildKnownFoeWorlds({dex:b.dex,ctx:q.ctx,sample:q.sample});
  assert.equal(q.force.filter(Boolean).length,2);assert.equal(v.scenarios.length,2);for(const [j,s] of v.scenarios.entries())for(const a of q.candidates){
   const w=hydrate(s,v.ledger,q.force,j);try{
    assert.deepEqual(w.p1.activeRequest.forceSwitch,q.force);assert.equal(w.p2.requestState,'');
    const cmd=nativeCommand(w,a);step(w,[cmd,null]);assert.deepEqual(w.p1.active.map(m=>m.species.id),a);assert.ok(w.p1.active.every(m=>!m.fainted&&m.hp>0));assert.equal(w.p1.requestState,'move');}
   finally{w.destroy();}
  }
  const emitted=[];const cut=runPolicy(q,'replacement-race',e=>emitted.push(e),{maxChoose:1,softMs:3000,remainingMsAtDispatch:3000});assert(!cut.complete);assert.equal(cut.nodes,1);assert.equal(emitted.length,0);
 }finally{b.destroy();}
});
test('worker-independent legal stock answer actually emits on the current revision before search completes',async()=>{
 const {b,c,orig}=boardPick(true),session=await require('./controller.cjs').start();let e=null;try{
  const r=await session.choose(b,c.seat,ours,11,{onFirst:x=>{assert.equal(e,null);e=x;assert.equal(x.revision,11);assert.equal(x.choice,orig.publicRecord.stock);}});
  assert.equal(r.stock,e.choice);assert.ok(e.firstMs<=r.finalMs);assert.ok(orig.legal.includes(r.choice));
 }finally{await session.close();b.destroy();}
});
