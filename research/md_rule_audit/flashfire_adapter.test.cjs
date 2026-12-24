'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {normalize,reduce,createPosition,PIN}=require('./flashfire_adapter.cjs');
const mig=process.env.KIRLIA_NEXT_MIGRATION_RUNTIME||path.join(__dirname,'../native_migration/runtime.cjs');
const next=process.env.KIRLIA_NEXT_NATIVE_DIR||path.join(__dirname,'../../out/engine/md-next/upstream');
const {load}=require(path.resolve(mig)),o=load(next,PIN),d=o.sim.Dex.mod('champions');
const extract=require(path.join(path.resolve(next),'dist/sim/battle.js')).extractChannelMessages;
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const set=(species,ability,item,moves)=>({species,ability,item,moves,nature:'Modest',level:50,evs:{hp:32,spa:32,spe:2},gender:d.species.get(species).gender||'M'});
function start(seat,ability='Flash Fire'){
 const ours=[set('Incineroar','Blaze','Sitrus Berry',['Flare Blitz','Protect']),set('Sylveon','Pixilate','Leftovers',['Protect']),
 set('Sneasler','Unburden','White Herb',['Protect']),set('Kingambit','Defiant','Black Glasses',['Protect'])];
 const theirs=[set('Heatran',ability,'Heatranite',['Flamethrower','Protect']),set('Primarina','Liquid Voice','Mystic Water',['Hyper Voice','Protect']),
 set('Whimsicott','Prankster','Focus Sash',['Protect']),set('Rillaboom','Grassy Surge','Assault Vest',['Fake Out'])];
 const b=new o.sim.Battle({formatid:'gen9championsvgc2026regmd',seed:[1,2,3,4],send(){},
 p1:{name:'P1',team:structuredClone(seat?theirs:ours)},p2:{name:'P2',team:structuredClone(seat?ours:theirs)}});
 assert(b.choose('p1','team 1234'));assert(b.choose('p2','team 1234'));
 return {b,seat,ours,theirs,h:b.sides[1-seat].active[0],att:b.sides[seat].active[0]};
}
function project(f,extra=[]){
 const {b,seat,ours}=f;
 const lines=extract(b.log.join('\n'),[0])[0].filter(x=>x&&x!=='|'&&!x.startsWith('|t:|')).concat(extra);
 const n=normalize(lines),v=reduce(d,n.lines,seat,ours);
 const mk=m=>({species:m.species.name,ability:m.ability,item:m.item,nature:m.set.nature,evs:{...m.set.evs},moves:m.moveSlots.map(x=>x.id)});
 const data={own:b.sides[seat].active.map(mk),opponent:b.sides[1-seat].active.map(mk)};
 const ledger={turn:v.turn,field:v.field,sides:v.sides,pokemon:{own:{},opponent:{}}};
 for(const [relative,k] of [['own','p'+(seat+1)],['opponent','p'+(2-seat)]])for(const r of Object.values(v.records[k]))if(r.active)
  ledger.pokemon[relative][r.species]={hp:r.hp,status:r.status,boosts:r.boosts,volatiles:{...r.volatiles}};
 return {ledger,data,lines,view:v};
}
function damage(b,attSeat,roll){
 const m=b.sides[attSeat].active.find(x=>id(x.species.baseSpecies)==='heatran'), target=b.sides[1-attSeat].active.find(x=>x.species.id==='sylveon');
 const v=b.dex.getActiveMove('flamethrower');v.willCrit=false;b.setActiveMove(v,m,target);b.randomizer=n=>Math.floor(n*(100-roll)/100);
 return b.actions.getDamage(m,target,v,true);
}
for(const seat of [0,1])test('native Fire Boost high/low and Mega exact after public activation, seat '+(seat+1),(t)=>{
 const f=start(seat);let w;
 try{
  f.b.actions.useMove('Flare Blitz',f.att,{target:f.h});assert.ok(f.h.volatiles.flashfire);
  let p=project(f);assert.equal(p.ledger.pokemon.opponent.heatran.volatiles.flashfire.source,'public-flash-fire-start');
  w=createPosition(o,p.data,p.ledger);assert.ok(w.p2.active[0].volatiles.flashfire);
  const base=[damage(f.b,1-seat,15),damage(f.b,1-seat,0)],restored=[damage(w,1,15),damage(w,1,0)];assert.deepEqual(restored,base);t.diagnostic('base native=restored '+JSON.stringify(base));w.destroy();w=null;
  assert(f.b.actions.runMegaEvo(f.h));assert.equal(f.h.ability,'watercompaction');assert.ok(f.h.volatiles.flashfire);
  p=project(f);assert.equal(p.ledger.pokemon.opponent.heatranmega.volatiles.flashfire.source,'public-flash-fire-start');assert.ok(!p.ledger.pokemon.opponent.heatranmega.volatiles.abilityflashfire);
  w=createPosition(o,p.data,p.ledger);assert.equal(w.p2.active[0].ability,'watercompaction');assert.ok(w.p2.active[0].volatiles.flashfire);
  const actual=[damage(f.b,1-seat,15),damage(f.b,1-seat,0)],pred=[damage(w,1,15),damage(w,1,0)];assert.deepEqual(pred,actual);assert.equal(actual[1],150);t.diagnostic('Mega native=restored '+JSON.stringify(actual));
 }finally{f.b.destroy();w?.destroy();}
});
test('actual departure and reentry clears verified same-entry boost',()=>{
 const f=start(0);let w;
 try{
  f.b.actions.useMove('Flare Blitz',f.att,{target:f.h});assert(f.b.actions.runMegaEvo(f.h));
  assert.ok(project(f).ledger.pokemon.opponent.heatranmega.volatiles.flashfire);
  const bench=f.b.p2.pokemon.find(m=>m.species.id==='whimsicott');assert(f.b.actions.switchIn(bench,0));assert(f.b.actions.switchIn(f.h,0));
  assert.ok(!f.h.volatiles.flashfire);
  const p=project(f);assert.ok(!p.ledger.pokemon.opponent.heatranmega.volatiles.flashfire);
  w=createPosition(o,p.data,p.ledger);assert.ok(!w.p2.active[0].volatiles.flashfire);
  assert.deepEqual([damage(w,1,15),damage(w,1,0)],[damage(f.b,1,15),damage(f.b,1,0)]);assert.equal(damage(w,1,0),100);
 }finally{f.b.destroy();w?.destroy();}
});
test('explicit end clears status and no public activation or forged legacy key creates boost',()=>{
 const f=start(0);let w;
 try{
  let p=project(f);assert.ok(!p.ledger.pokemon.opponent.heatran.volatiles.flashfire);
  p.ledger.pokemon.opponent.heatran.volatiles.flashfire={source:'public-flash-fire-start',species:'heatran',relativeSide:'opponent'};
  p.ledger.pokemon.opponent.heatran.volatiles.abilityflashfire={turn:1};
  w=createPosition(o,p.data,p.ledger);assert.ok(!w.p2.active[0].volatiles.flashfire);w.destroy();w=null;
  f.b.actions.useMove('Flare Blitz',f.att,{target:f.h});assert(f.b.actions.runMegaEvo(f.h));
  p=project(f,['|-end|p2a: Heatran|Flash Fire']);assert.ok(!p.ledger.pokemon.opponent.heatranmega.volatiles.flashfire);
  w=createPosition(o,p.data,p.ledger);assert.ok(!w.p2.active[0].volatiles.flashfire);
 }finally{f.b.destroy();w?.destroy();}
});
test('indistinguishable public prefix has no hidden boost and wrong/mixed pin fails closed',()=>{
 const a=start(0,'Flash Fire'),b=start(0,'Flame Body');try{
  const x=project(a),y=project(b);assert.notEqual(a.h.ability,b.h.ability);assert.deepEqual(x.lines,y.lines);
  assert.deepEqual(x.ledger,y.ledger);assert.ok(!x.ledger.pokemon.opponent.heatran.volatiles.flashfire);
  const old=require('../../tools/offline_arena.cjs').runtime();
  assert.throws(()=>createPosition(old,x.data,x.ledger),/requires exact corrected/);
  const forged={...old,runtime:{revision:PIN},formatId:'gen9championsvgc2026regmd'};
  assert.throws(()=>createPosition(forged,x.data,x.ledger),/Mixed native pin/);
 }finally{a.b.destroy();b.b.destroy();}
});

test('base-form switch clears proof even within one turn and a fresh public hit renews it',()=>{
 const f=start(1);let w;
 try{
  f.b.actions.useMove('Flare Blitz',f.att,{target:f.h});assert.ok(f.h.volatiles.flashfire);
  const bench=f.b.p1.pokemon.find(m=>m.species.id==='whimsicott');assert(f.b.actions.switchIn(bench,0));assert(f.b.actions.switchIn(f.h,0));
  assert.ok(!f.h.volatiles.flashfire);let p=project(f);assert.ok(!p.ledger.pokemon.opponent.heatran.volatiles.flashfire);
  w=createPosition(o,p.data,p.ledger);assert.ok(!w.p2.active[0].volatiles.flashfire);w.destroy();w=null;
  f.b.actions.useMove('Flare Blitz',f.att,{target:f.h});assert.ok(f.h.volatiles.flashfire);
  p=project(f);assert.ok(p.ledger.pokemon.opponent.heatran.volatiles.flashfire);
  w=createPosition(o,p.data,p.ledger);assert.deepEqual([damage(w,1,15),damage(w,1,0)],[damage(f.b,0,15),damage(f.b,0,0)]);
 }finally{f.b.destroy();w?.destroy();}
});
