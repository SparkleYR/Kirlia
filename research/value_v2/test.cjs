'use strict';
const test=require('node:test'),A=require('node:assert/strict'),fs=require('node:fs');
const {runtime,publicLines}=require('../../tools/offline_arena.cjs');
const {NAMES,nativeFour,nativeField,teacherVector,declassifyOwn,studentVector,publicView,score,vector}=require('./features.cjs');
const {panel,make,appendStep,run,cfg,fours}=require('./generate.cjs');
const owner=runtime(),groups=panel(owner);
function board(){const teams=groups[0].teams,b=make(owner,teams,11777);appendStep(b,['team 1234','team 1234']);return {b,teams};}
test('registered selected fours globally disjoint across train, calibrate and new-evaluation groups',()=>{
 const seen=new Set(); A.equal(groups.length,60);
 for(const g of groups)for(const six of g.teams){const fs=fours(six);A.equal(new Set(fs).size,15);for(const k of fs){A.ok(!seen.has(k));seen.add(k);}}
 A.equal(seen.size,60*2*15);
});
test('teacher board complements seats and ignores active slot order, RNG, group id and unused metadata',()=>{
 const {b}=board();
 try{const x=teacherVector(b),y=teacherVector(b,1);
  A.ok(x.every((z,i)=>Math.abs(z+y[i])<1e-11));A.equal(x.length,NAMES.length);
  const a=nativeFour(b.p1),c=nativeFour(b.p2),f=nativeField(b);a.mons.reverse();c.mons.reverse();
  A.ok(x.every((z,i)=>Math.abs(z-vector(b.dex,a,c,f)[i])<1e-10));
  b.prng=new owner.sim.PRNG([1,2,3,4]);A.deepEqual(teacherVector(b),x);
 }finally{b.destroy();}
});
test('public features exclude actual hidden opposing bench, PP, ability, move, item and speed',()=>{
 const {b,teams}=board();try{
 const own=declassifyOwn(b.p1),lines=publicLines(b),v=()=>publicView(b.dex,lines,own,teams[0],0),p=studentVector(b.dex,v()),t=teacherVector(b);
 A.equal(v().foes.mons.filter(m=>m.unknown).length,2);
 const enemy=b.p2.pokemon.find(m=>!m.isActive);enemy.hp=1;enemy.item='choicescarf';enemy.ability='swiftswim';enemy.storedStats.spe=312;
 enemy.moveSlots[0]={...enemy.moveSlots[0],id:'extremespeed',pp:0};b.p2.active[0].moveSlots[0].pp=0;
 A.deepEqual(studentVector(b.dex,v()),p);A.notDeepEqual(teacherVector(b),t);
 A.throws(()=>publicView(b.dex,[...lines,'|win|A'],own,teams[0],0),/prefix/);
 A.throws(()=>publicView(b.dex,[...lines,'|split|p2'],own,teams[0],0),/prefix/);
 }finally{b.destroy();}
});
test('relabel the game seats with same information: student and probability are invariant',()=>{
 const {b,teams}=board();try{
 const own=declassifyOwn(b.p1),lines=publicLines(b),encode=(prefix,i)=>studentVector(b.dex,publicView(b.dex,prefix,own,teams[0],i));
 const swap=l=>l.replace(/p[12](?=[ab]:|\|)/g,m=>m==='p1'?'p2':'p1');
 A.deepEqual(encode(lines,0),encode(lines.map(swap),1));
 const m={schema:'kirlia-v2-value/1',view:'teacher',names:NAMES,weights:NAMES.map(()=>.01),bias:0};
 const x=teacherVector(b);A.ok(Math.abs(score(m,x)+score(m,x.map(z=>-z))-1)<1e-12);
 A.throws(()=>score({...m,view:'untrusted'},x),/Incompatible/);
 A.throws(()=>score(m,[NaN,...x.slice(1)]),/Incompatible/);
 }finally{b.destroy();}
});
test('resources: own PP exhaustion, guard chain and remaining Tailwind duration change features',()=>{
 const {b}=board();try{
 const own=nativeFour(b.p1),foe=nativeFour(b.p2),field=nativeField(b),go=()=>vector(b.dex,own,foe,field);
 const lived=own.mons.find(m=>m.active&&m.alive),q=lived.moves.find(x=>b.dex.moves.get(x.id).category!=='Status'),base=go();
 q.pp=0;lived.stall=true;own.tailwind={id:'tailwind',remaining:[1,1]};
 const y=go();A.ok(y[NAMES.indexOf('active_damage_pp')]<base[NAMES.indexOf('active_damage_pp')]);
 A.equal(y[NAMES.indexOf('pp_empty_attack')]-base[NAMES.indexOf('pp_empty_attack')],1);
 A.equal(y[NAMES.indexOf('stalled_guard')]-base[NAMES.indexOf('stalled_guard')],1);
 own.tailwind.remaining=[3,3];A.equal(go()[NAMES.indexOf('tailwind')]-y[NAMES.indexOf('tailwind')],2);
 }finally{b.destroy();}
});
test('only pre-action states; exact command replay reproduces once problematic RNG seed 17317',()=>{
 const data=run(owner,groups[26],4);A.equal(data.seed,17317);A.ok(data.protocol.includes(data.winner===1?'|win|A':data.winner===0?'|win|B':'|tie'));
 A.ok(data.states.length>0&&data.states.every(s=>s.turn<=data.turns));A.ok(data.steps.length<=cfg.maxRequests);
 const {b}=board();try{b.ended=true;A.throws(()=>teacherVector(b),/Nonterminal/);}finally{b.destroy();}
});
