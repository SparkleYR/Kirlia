'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const U=require('./runtime.cjs'),N=require('./arena.cjs'),{exhibit}=require('./effects-example.cjs'),{analyze}=require('./engine-next.cjs'),{render}=require('./page.cjs'),{boardState,policyBoard}=require('./annotations.cjs');
const E=require('../meta_public_effects/public-effects.cjs'),Effect=require('./effects-view.cjs'),P=require('./request-boundary/phase.cjs'),S=require('./scripted-effects.cjs');
const {EffectsController}=require('../meta_actor_next/worker-effects-controller.cjs'),R=require('../meta_actor_next/actor-effects-visible.cjs'),H=require('../meta_actor_next/effects-sample.cjs'),{buildSample}=require('../../tools/recovery_projection.cjs');
const {setup,choose,move,m,full,second}=require('../native_migration/diagnostic.cjs');
const o=U.runtime(),dex=o.sim.Dex.mod('champions'),id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function fixture(kind,mirror=false,opts={}){
 const f=exhibit(o,{kind,mirror,...opts}),b=setup(o,f.teams,f.nativeSeed);
 choose(b,f.opening[1]);return {b,teams:f.teams,actor:mirror?1:0,kind};
}
function ownPrior(sets){const p={species:{}};for(const m of sets){const s=dex.species.get(m.species),entry={species:m.species,formOnMega:dex.items.get(m.item).megaStone?.[s.name]||null,item:m.item,ability:m.ability,moves:m.moves,nature:m.nature,sp:m.evs,count:1,topEight:0,events:{}};p.species[id(s.baseSpecies)]={total:1,topEight:0,sets:[entry]};}return p;}
function input(f,i,known=false){const {request,legal}=P.options(f.b,i),publicLines=U.publicLines(f.b),ownTeam=f.teams[i],proof=Effect.get(o,{publicLines,seat:i,ownRegistration:ownTeam,ownRequest:request}).proof,{pub,swallowed}=boardState(o,publicLines,ownTeam,i),fallback=S.choose(f.b,i,legal,policyBoard(pub,swallowed),proof);return {owner:o,b:f.b,i,ownTeam,publicLines,legal,fallback,budgetMs:3000,request,...(known?{prior:ownPrior(f.teams[1-i])}:{})};}
function read(q){return analyze({owner:o,publicLines:q.publicLines,ownRegistration:q.ownTeam,ownRequest:q.request,seat:q.i,...(q.prior?{prior:q.prior}:{})});}
const stable=x=>{const {elapsedMs,...rest}=x;return rest;};
function ownStep(f,act,opp){const arr=[];arr[f.actor]=act;arr[1-f.actor]=opp;choose(f.b,arr);}
for(const mirror of [false,true])for(const kind of ['protean','libero'])test(`actual ${kind} current typing/consumed flag restores in passive range and worker both perspectives, mirror ${mirror}`,async t=>{
 const f=fixture(kind,mirror),seat=f.actor,sp=f.b.sides[seat].active[0],con=new EffectsController();
 try{
  assert.equal(sp.getTypes().join('/'),'Normal');assert.ok(sp.abilityState[kind]);
  for(const i of [seat,1-seat]){
   const q=input(f,i,true),before=JSON.stringify(f.b.toJSON()),a=read(q);
   assert.ok(a.currentEffects.facts.some(x=>x.includes('currently Normal-type')&&x.includes('cannot activate again')));
   assert.match(render({phase:'move',analysis:a}),/currently Normal-type/);
   const row=a.damage.find(x=>x.actor==='gengar'&&x.target===sp.species.id&&x.move==='shadowball');
   assert.ok(row,JSON.stringify(a.unknown));assert.equal(row.min,0);assert.equal(row.max,0);
   if(i!==seat){
    // Two actual own offered options isolate the fallback type distinction
    // without querying native hidden legality. Shadow Ball must not outrank
    // a non-immune Sludge Bomb into the witnessed Normal target.
    const pair=['move 2 1, move 2','move 3 1, move 2'];
    assert.ok(pair.every(x=>q.legal.includes(x)));
    const proof=E.evidence(o,{publicLines:q.publicLines,ownRegistration:q.ownTeam,seat:i}),board=boardState(o,q.publicLines,q.ownTeam,i);
    assert.equal(S.choose(f.b,i,pair,policyBoard(board.pub,board.swallowed),proof),pair[1]);
   }
   const {sample,unsupported}=buildSample({b:f.b,i,ownTeam:q.ownTeam,revision:1,lines:q.publicLines});assert.ok(sample&&!unsupported,unsupported);
   const h=H.hydrate(o,{sample,seat:i,ownTeam:q.ownTeam,publicLines:q.publicLines});
   try{const x=h.world.sides[i===seat?0:1].active.find(m=>m?.species.id===sp.species.id);assert.deepEqual(x.getTypes(),['Normal']);assert.equal(x.abilityState[kind],true);}finally{h.world.destroy();}
   const direct=R.rank({...q,revision:1,deadlineMs:3000}),actual=await con.choose(q);assert.equal(direct.status,'computed',direct.reason);assert.equal(actual.status,'computed',actual.reason);assert.equal(actual.choice,direct.chosen);assert.ok(q.legal.includes(actual.choice));assert.equal(JSON.stringify(f.b.toJSON()),before);
  }
  // Actual next native attack retains the spent Normal type. Gengar's Shadow
  // Ball is immune even after Ice Beam (Protean) or Low Kick (Libero).
  const hp=sp.hp,logAt=U.publicLines(f.b).length;
  ownStep(f,(kind==='protean'?'move 2 2':'move 3 2')+', move 1','move 2 1, move 2');
  assert.equal(sp.hp,hp);assert.deepEqual(sp.getTypes(),['Normal']);assert.ok(sp.abilityState[kind]);assert.ok(!U.publicLines(f.b).slice(logAt).some(x=>x.includes('|typechange|')));
  ownStep(f,'switch 3, move 1','move 1, move 2');assert.equal(read(input(f,seat,true)).currentEffects.facts.some(x=>x.includes('Normal-type')),false);
  ownStep(f,'switch 3, move 1','move 1, move 2');assert.equal(f.b.sides[seat].active[0],sp);assert.equal(sp.abilityState[kind],undefined);
  const after=read(input(f,seat,true));assert.ok(!after.currentEffects.facts.some(x=>x.includes('currently Normal-type')));assert.ok(!after.damage.some(x=>x.actor===sp.species.id),'unspent attack types must not use old STAB');
  t.diagnostic('actual current Normal/consumed native; Shadow Ball 0%, exact worker/direct on both own and foe perspective; reentry clears and unspent range withheld');
 }finally{f.b.destroy();await con.close();}
});
for(const mirror of [false,true])for(const escape of [null,'ghost','shed'])test(`native binding UI and actor gate: mirror ${mirror}, escape ${escape||'none'}`,async()=>{
 const f=fixture('binding',mirror,{escape}),seat=f.actor,b=f.b,mon=b.sides[seat].active[0],con=new EffectsController();
 try{
  assert.ok(mon.volatiles.partiallytrapped);const q=input(f,seat),p=read(q),html=render({phase:'move',analysis:p});
  assert.ok(p.currentEffects.withheld);assert.equal(p.speed.length,0);assert.equal(p.damage.length,0);assert.match(html,/binding residual/);assert.match(html,/expiry counter 4 or 5/);
  assert.equal(!!mon.trapped,!escape);
  if(escape){assert.match(html,/can choose a voluntary switch/);assert.doesNotMatch(html,/own visible request marks it trapped/);}
  else assert.match(html,/own visible request marks it trapped/);
  const before=JSON.stringify(b.toJSON());
  for(const i of [seat,1-seat]){
   const z=input(f,i),a=read(z);
   if(i!==seat){assert.match(a.currentEffects.support.join(' '),/private switch request is not observed/);assert.ok(!a.currentEffects.facts.some(v=>v.includes('marks it trapped')));}
   const d=R.rank({...z,revision:2}),w=await con.choose(z);assert.equal(d.status,'fallback');assert.equal(w.status,'fallback');assert.match(d.reason,/Public binding uncertainty/);assert.match(w.reason,/Public binding uncertainty/);assert.equal(w.choice,z.fallback);assert.ok(z.legal.includes(w.choice));
  }
  assert.equal(JSON.stringify(b.toJSON()),before);
  // Genuine source departure or recipient escape, then reentry. No stale
  // binding or stale own trapped claim is permitted across those boundaries.
  if(escape){ownStep(f,'switch 3, move 1','move 2, move 2');ownStep(f,'switch 3, move 1','move 2, move 2');}
  else{ownStep(f,'move 2, move 1','switch 3, move 2');ownStep(f,'move 2, move 1','switch 3, move 2');}
  const cleared=read(input(f,seat));assert.equal(cleared.currentEffects.withheld,false);assert.ok(!cleared.currentEffects.facts.some(x=>/binding|trapped/.test(x)));assert.ok(!mon.volatiles.partiallytrapped);
 }finally{b.destroy();await con.close();}
});
for(const seat of [0,1])test(`hidden Binding Band vs no item: identical actor, view and legal menu seat ${seat}`,async t=>{
 const victim=m('Clefable','Magic Guard','Calm',['Protect','Calm Mind','Moonblast'],'',{hp:32,spd:32,def:2}),support=m('Vaporeon','Water Absorb','Bold',['Protect','Wish'],'',{hp:32,def:32,spd:2}),fire=m('Scovillain','Insomnia','Calm',['Fire Spin','Protect','Leech Seed'],'',{hp:32,spd:32,spe:2});
 const rows=[],con=new EffectsController();
 try{for(const band of [false,true]){
  const teams=[full(victim,support),full({...fire,item:band?'Binding Band':''},second)];if(seat)teams.reverse();
  const b=setup(o,teams,[17,29,76,4]);
  try{
   const cmds=[];cmds[seat]='move 2, move 1';cmds[1-seat]='move 1 1, move 2';choose(b,cmds);
   const q=input({b,teams},seat),visible=read(q),r=await con.choose(q),actual=b.sides[seat].active[0].volatiles.partiallytrapped;
   assert.ok(actual);assert.equal(r.status,'fallback');assert.match(r.reason,/Public binding uncertainty/);assert.match(visible.currentEffects.support.join(' '),/divisor 6 or 8/);assert.match(visible.currentEffects.support.join(' '),/counter 4 or 5/);
   rows.push({divisor:actual.boundDivisor,publicLines:q.publicLines,request:q.request,legal:q.legal,reading:stable(visible),choice:r.choice,reason:r.reason});
  }finally{b.destroy();}
 }
 assert.notEqual(rows[0].divisor,rows[1].divisor);for(const k of ['publicLines','request','legal','reading','choice','reason'])assert.deepEqual(rows[0][k],rows[1][k],k);
 t.diagnostic('same spectator+own request, different hidden divisor 8 vs6, same abstention and choice; no hidden item identification');
 }finally{await con.close();}
});
test('unsupported public type effect or incomplete chronology withholds claims; raw actor rejects stale and oracle subset',()=>{
 const f=fixture('protean');
 try{
  const q=input(f,0,true),mutations=[q.publicLines.slice(0,-1),q.publicLines.filter(l=>l!=='|upkeep'),q.publicLines.map(l=>l.includes('|typechange|')?l.replace('[from] ability: Protean','[from] move: Reflect Type'):l)];
  for(const lines of mutations){
   const a=read({...q,publicLines:lines});assert.equal(a.currentEffects.withheld,true);assert.equal(a.speed.length,0);assert.equal(a.damage.length,0);assert.ok(!a.currentEffects.facts.length);assert.match(render({phase:'move',analysis:a}),/projection withheld/);
   assert.throws(()=>R.rank({...q,publicLines:lines,revision:1}),/Stale/);
  }
  assert.throws(()=>R.rank({...q,legal:q.legal.slice(1),revision:1}),/oracle subset/);
  const genuine=E.evidence(o,{publicLines:q.publicLines,seat:0,ownRegistration:q.ownTeam});assert.throws(()=>E.variants(structuredClone(genuine)),/unverified public proof/);
 }finally{f.b.destroy();}
});

for(const mirror of [false,true])test(`natural expiry narrows to singleton and restores actual actor availability, mirror ${mirror}`,async t=>{
 const fx=exhibit(o,{kind:'binding',mirror}),seat=mirror?1:0,b=setup(o,fx.teams,[17,29,77,4]),f={b,teams:fx.teams,actor:seat},con=new EffectsController();
 try{
  // Same deterministic native control as the independently verified expiry
  // receipt: max damage, no random secondary, genuine native duration RNG.
  b.randomizer=n=>n;b.randomChance=(n,d)=>n>=d/2;choose(b,fx.opening[1]);
  const target=b.sides[seat].active[0];assert.equal(target.volatiles.partiallytrapped.duration,5);
  for(let k=2;k<6;k++){
   const q=input(f,seat),p=E.evidence(o,{publicLines:q.publicLines,seat,ownRegistration:q.ownTeam});assert.ok(E.variants(p).length>1);assert.ok(read(q).currentEffects.withheld);ownStep(f,'move 2, move 1','move 2, move 2');
  }
  assert.equal(b.turn,6);assert.equal(target.volatiles.partiallytrapped.duration,1);
  for(const i of [seat,1-seat]){
   const q=input(f,i,true),p=E.evidence(o,{publicLines:q.publicLines,seat:i,ownRegistration:q.ownTeam});assert.equal(E.variants(p).length,1);assert.deepEqual(p.binding[0].remaining,[1]);
   const a=read(q);assert.equal(a.currentEffects.withheld,false);assert.match(a.currentEffects.support.join(' '),/expiry counter 1/);assert.ok(a.speed.length&&a.damage.length);
   const {sample,unsupported}=buildSample({b,i,ownTeam:q.ownTeam,revision:1,lines:q.publicLines});assert.ok(sample&&!unsupported,unsupported);
   const h=H.hydrate(o,{sample,seat:i,ownTeam:q.ownTeam,publicLines:q.publicLines});try{const m=h.world.sides[i===seat?0:1].active[0];assert.equal(m.volatiles.partiallytrapped.duration,1);assert.equal(m.volatiles.partiallytrapped.boundDivisor,8);assert.ok(m.trapped);}finally{h.world.destroy();}
   const d=R.rank({...q,revision:2}),w=await con.choose(q);assert.equal(d.status,'computed',d.reason);assert.equal(w.status,'computed',w.reason);assert.equal(w.choice,d.chosen);
  }
  ownStep(f,'move 2, move 1','move 2, move 2');assert.ok(!target.volatiles.partiallytrapped);assert.ok(!read(input(f,seat)).currentEffects.facts.some(x=>x.includes('binding')));
  t.diagnostic('actual duration 5→1; all previous ambiguous frames withheld, singleton native state/actor qualified, expiry clears');
 }finally{b.destroy();await con.close();}
});
