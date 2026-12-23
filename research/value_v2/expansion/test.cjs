'use strict';
const test=require('node:test'),A=require('node:assert/strict'),{runtime,publicLines}=require('../../../tools/offline_arena.cjs');
const P=require('../generate.cjs'),F=require('../features.cjs'),{names,teacher,student,ownView,extra,predict}=require('./relations.cjs'),G=require('./generate.cjs');
const owner=runtime(),old=P.panel(owner),g=G.panel(owner);
test('all extension groups incl preservation are disjoint from all original possible fours',()=>{const seen=new Set(old.flatMap(r=>r.teams.flatMap(P.fours)));
 for(const r of g)for(const t of r.teams){const keys=P.fours(t);A.ok(keys.every(k=>!seen.has(k)));keys.forEach(k=>seen.add(k));}
 A.equal(g.filter(r=>r.split==='preservation').length,16);A.equal(g.filter(r=>r.split!=='preservation').length*G.cfg.repeats,2304);});
test('new relation columns cannot observe hidden bench, unrevealed attacking moves, item, speed or RNG',()=>{
 const six=old[0].teams,b=P.make(owner,six,772);try{P.appendStep(b,['team 1234','team 1234']);
 const lines=publicLines(b),mine=ownView(b.p1),go=()=>student(b.dex,lines,mine,six[0],0),x=go(),t=teacher(b);
 const e=b.p2.active[0],bench=b.p2.pokemon.find(m=>!m.isActive);e.item='choicescarf';e.moveSlots[0].id='extremespeed';e.storedStats.spe=400;bench.hp=1;
 b.prng=new owner.sim.PRNG([2,3,6,11]);A.deepEqual(go(),x);A.notDeepEqual(teacher(b),t);
 A.equal(names.length,71);A.ok(x.every(Number.isFinite));A.throws(()=>student(b.dex,[...lines,'|win|B'],mine,six[0],0));
 const left=teacher(b),right=teacher(b,1);A.ok(left.every((v,i)=>Math.abs(right[i]+v)<1e-10));
 }finally{b.destroy();}
});
test('priority and type-immunity target controls in public tactical proxies',()=>{
 const b=P.make(owner,old[0].teams,772);try{P.appendStep(b,['team 1234','team 1234']);const one=F.nativeFour(b.p1),two=F.nativeFour(b.p2);
 const m=one.mons[0],n=two.mons[0];one.mons=[m];two.mons=[n];m.moves=[{id:'extremespeed',pp:8,maxpp:8}];m.active=n.active=true;
 m.types=['Normal'];m.full=n.full=true;n.types=['Grass'];n.hp=.01;n.ability='none';
 let x=extra(b.dex,one,two,{}),idx=names.slice(F.NAMES.length).indexOf('priority_finish');A.ok(x[idx]>.7);
 n.types=['Ghost'];let y=extra(b.dex,one,two,{});A.ok(y[idx]<x[idx]);n.types=['Grass'];n.ability='armortail';A.ok(extra(b.dex,one,two,{})[idx]<x[idx]);
 }finally{b.destroy();}
});

test('schema/length/mode fail closed, terminal teacher excluded',()=>{
 const m={schema:'kirlia-v2-value/1',view:'teacher',weights:names.map(()=>0),names,bias:0};
 A.equal(predict(m,names.map(()=>0)),.5);A.throws(()=>predict(m,[]));A.throws(()=>predict({...m,view:'live'},m.weights));
 A.throws(()=>teacher({ended:true},0),/Nonterminal/);
});
