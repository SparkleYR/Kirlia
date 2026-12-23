'use strict';
const test=require('node:test'),A=require('node:assert/strict'),{runtime,publicLines}=require('../../tools/offline_arena.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {N,declassifyOwn,encodeContext,state,semantics}=require('./encoder.cjs'),{rank}=require('./student.cjs'),{labelTarget}=require('./prepare.cjs');
const G=require('../value_v2/generate.cjs'),owner=runtime(),rows=require('../../tests/fixtures/competitive/md-synthetic-v1.json').rosters.filter(r=>r.split==='development');
function fixture(){const teams=[rows[0].team,rows[1].team],b=G.make(owner,teams,7721);G.appendStep(b,['team 1234','team 1234']);return {b,teams};}
function view(b,team,i=0){return {seat:i,public_prefix:publicLines(b),own_registration:team,own:declassifyOwn(b.sides[i])};}
test('public encoding independent of actual hidden opposing builds, bench, RNG and PP',()=>{
 const {b,teams}=fixture();try{
 const legal=arenaLegal(owner,b,0),ctx=view(b,teams[0]),x=encodeContext(b.dex,ctx,legal,legal[0]);
 const foe=b.p2.pokemon.find(m=>!m.isActive);foe.item='choicescarf';foe.storedStats.spe=309;foe.hp=1;foe.moves[0]='extremespeed';
 b.p2.active[0].moveSlots[0].pp=0;b.prng=new owner.sim.PRNG([3,1,4,1]);
 const y=encodeContext(b.dex,view(b,teams[0]),legal,legal[0]);A.deepEqual(x,y);A.equal(x.names.length,N.length);
 A.throws(()=>encodeContext(b.dex,{...ctx,public_prefix:[...ctx.public_prefix,'|win|A']},legal,legal[0]));
 A.throws(()=>encodeContext(b.dex,{...ctx,public_prefix:[...ctx.public_prefix,'|split|p2']},legal,legal[0]));
 }finally{b.destroy();}
});
test('native swapped move menu indices preserve move ID/target semantics and learned features',()=>{
 const {b,teams}=fixture();try{
 const ctx=view(b,teams[0]),legal=arenaLegal(owner,b,0),anchor=legal.find(c=>c.startsWith('move 1 '));
 A.ok(anchor);A.ok(ctx.own.active_moves[0].length>=2);
 const x=encodeContext(b.dex,ctx,[anchor],anchor),other=structuredClone(ctx);
 const a=other.own.active_moves[0];[a[0],a[1]]=[a[1],a[0]];
 const moved=anchor.replace(/^move 1 /,'move 2 '),y=encodeContext(b.dex,other,[moved],moved);
 A.deepEqual(x.keys,y.keys);A.deepEqual(x.x,y.x);
 A.throws(()=>encodeContext(b.dex,ctx,[anchor,anchor],anchor));
 }finally{b.destroy();}
});
test('teacher unknown/discordant candidates masked, strong same-world positive and negative remain',()=>{
 const world=(d,net)=>({samples:12,delta:d,paired_net:net,paired_won:net>0?net:0,paired_lost:net<0?-net:0,paired_tie:12-Math.abs(net)});
 const make=(action,worlds,eligible=true)=>({action,worlds,eligible});
 const legal=['actor','good','bad','discord','unknown'];const row={legal,incumbent:'actor',labels:[make('actor',[world(0,0),world(0,0)]),make('good',[world(.25,4),world(.2,3)]),make('bad',[world(-.2,-4),world(-.3,-5)]),make('discord',[world(.3,5),world(-.3,-5)])]},out=labelTarget(row,{commands:legal});
 A.deepEqual(out.mask,[0,1,2]);A.deepEqual(out.strong,[0,1,-1]);A.ok(out.targets[1]>out.targets[0]&&out.targets[0]>out.targets[2]);
 const changed=structuredClone(row);changed.labels.push(make('nonlegal',[world(.3,5),world(.3,5)]));A.throws(()=>labelTarget(changed,{commands:legal}));
});
test('student never changes legal anchor on ties or expired clock',()=>{
 const {b,teams}=fixture();try{
  const ctx=view(b,teams[0]),legal=arenaLegal(owner,b,0),m={schema:'kirlia-public-distill-1',view:'public-prefix-own-menu-only',names:N,weights:N.map(()=>0),margin:1,release:false};
  A.equal(rank(m,b.dex,ctx,legal,legal[0]).choice,legal[0]);
  const r=rank(m,b.dex,ctx,legal,legal[0],2,()=>3);A.equal(r.choice,legal[0]);A.equal(r.tardy,true);
  A.throws(()=>rank({...m,weights:[0]},b.dex,ctx,legal,legal[0]));
 }finally{b.destroy();}
});
