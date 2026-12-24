'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load,OLD,CANDIDATE}=require('./runtime.cjs'),{run,attack,setup,full,primer,chomp,heat,dragon,support,host,fish}=require('./diagnostic.cjs'),{damage}=require('./projection.cjs'),{control}=require('./controls.cjs');
const old=load(process.env.KIRLIA_NATIVE_OLD||'out/engine/md/upstream',OLD),next=load(process.env.KIRLIA_NATIVE_7AA,CANDIDATE);
const study=run(old,next);
test('official full single-target spread power: four moves, both seats; genuine second target still discounted',()=>{
 for(const which of ['Hyper Voice','Heat Wave','Rock Slide','Dragon Energy'])for(const seat of [0,1]){
  const rows=Object.fromEntries(study.rows.filter(r=>r.a.which===which&&r.a.seat===seat).map(r=>[r.a.kind,r]));
  assert.ok(rows.linked.a.spread);assert.ok(!rows.linked.b.spread);assert.ok(rows.linked.b.host>rows.linked.a.host);
  assert.equal(rows.linked.b.host,rows.solo.a.host);assert.equal(rows.linked.b.host,rows.solo.b.host);
  assert.equal(rows.two.a.host,rows.two.b.host);assert.equal(rows.twoProtect.a.host,rows.twoProtect.b.host);
  assert.equal(rows.two.b.host,rows.linked.a.host);assert.ok(rows.two.b.spread);assert.ok(rows.twoProtect.b.spread);
  assert.ok(rows.two.b.hits.some(h=>h.target==='milotic'));assert.ok(!rows.twoProtect.b.hits.some(h=>h.target==='milotic'));
  for(const z of [rows.linked.a,rows.linked.b])assert.equal(z.partnerLoss,0);
  assert.ok(!rows.linked.b.move.includes('[spread]'));assert.ok(!rows.linked.b.logs.some(l=>l.includes('Tatsugiri')));
 }
});
test('Earthquake verifies eligible ally still counts; no ally restores single-hit power',()=>{
 const r=study.rows.filter(r=>r.a.which==='Earthquake');
 for(const ally of [false,true]){
  const [l,s]=r.filter(x=>x.a.ownAlly===ally);
  assert.equal(l.a.kind,'linked');assert.equal(s.a.kind,'solo');assert.equal(l.b.host,s.b.host);assert.equal(l.b.spread,ally);
  if(ally)assert.equal(l.a.host,l.b.host);else assert.ok(l.a.host<l.b.host);
 }
});
test('single-target alias retargets swallowed slot to host; never applies damage to swallowed',()=>{
 for(const seat of [0,1]){
  const [a,b]=study.rows.filter(x=>x.a.which==='Moonblast'&&x.a.seat===seat);
  assert.equal(a.a.host,b.a.host);assert.equal(a.b.host,b.b.host);assert.equal(a.a.host,a.b.host);
  assert.equal(b.b.partnerLoss,0);
 }
});
test('Commander stages retained; Order Up no extra boost after fish fainted in 7aa (upstream behavior)',()=>{
 for(const env of ['old','new']){
  const [alive,dead]=study.orderUp[env];assert.equal(alive.boost0.atk,2);assert.equal(alive.final.atk,3);
  assert.equal(dead.afterFaint.hostBoost.atk,2);assert.equal(dead.afterFaint.fainted,true);assert.equal(dead.afterFaint.isActive,false);
  assert.equal(dead.final.atk,env==='old'?3:2);
  for(const k of ['def','spa','spd','spe'])assert.equal(dead.final[k],2);
 }
});
test('separate migration presentation exact max damage agrees with actual native linked rolls',()=>{
 for(const [mon,id,move] of [[primer,'hypervoice','Hyper Voice'],[chomp,'rockslide','Rock Slide'],[heat,'heatwave','Heat Wave'],[dragon,'dragonenergy','Dragon Energy']]){
  const b=setup(next,[full(mon,support),full(host,fish)]);
  try{
   const original=JSON.stringify(b.toJSON()),p=damage(next,b,0,0,0,id,0);
   assert.ok(p);assert.equal(p.amount,study.rows.find(r=>r.b.which===move&&r.b.seat===0&&r.b.kind==='linked').b.host);assert.equal(p.spread,false);
   const low=damage(next,b,0,0,0,id,15),nativeLow=attack(next,mon,move,{kind:'linked',roll:15});assert.equal(low.amount,nativeLow.host);assert.ok(low.amount<=p.amount);
   assert.equal(damage(next,b,0,0,1,id,0),null);assert.equal(JSON.stringify(b.toJSON()),original);
  }finally{b.destroy();}
 }
 assert.throws(()=>damage(old,null,0,0,0,'hypervoice'),/7aa/);
});
test('unaffected native control matrix and bridge serialization/replacement behavior unchanged',()=>{
 const a=control(old),b=control(next);assert.deepEqual(b,a);
 assert.deepEqual(b.speed.normal.order,['p1a','p2a']);assert.deepEqual(b.speed.scarf.order,['p2a','p1a']);assert.deepEqual(b.speed.trick.order,['p1a','p2a']);assert.deepEqual(b.speed.par.order,['p1a','p2a']);
 assert.ok(b.priority.fresh.flinch);assert.ok(!b.priority.fresh.attacks.includes('Grassy Glide'));assert.ok(b.priority.spent.attacks.includes('Grassy Glide'));
 assert.equal(b.weather.ordinary.initial,5);assert.equal(b.weather.extended.initial,8);
 assert.equal(b.revival.hp,Math.floor(b.revival.maxhp/2));assert.equal(b.revival.active,'pawmot');
});
