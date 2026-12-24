'use strict';
// Native offline arena as oracle. Only the controlling side's private request
// and the spectator channel may be read when reconstructing the other side.
const test=require('node:test'),assert=require('node:assert/strict');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs');
const {publicLines}=require('../../tools/offline_arena.cjs');
const {buildSample,correctForecast,normalize,reduce}=require('../../tools/recovery_projection.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {arenaLegal,describeTarget}=require('../../tools/recovery_menu.cjs');
const pins=[['362d','out/engine/md/upstream','baseline'],['7aa','out/engine/md-live/upstream','live-md']];
const mon=(species,ability,moves,item='')=>({species,ability,moves,item,level:50,nature:'Serious',evs:{hp:32,spe:2,atk:32}});
const reserves=[mon('Vaporeon','Water Absorb',['protect']),mon('Heatran','Flash Fire',['protect']),
 mon('Milotic','Competitive',['protect']),mon('Scizor','Technician',['protect']),mon('Dragonite','Multiscale',['protect'])];
const teams=[[mon('Rampardos','Mold Breaker',['rockslide','protect'],'Focus Sash'),...reserves],
 [mon('Lucario','Inner Focus',['closecombat','protect'],'Choice Band'),...reserves]];
function step(b,...commands){for(const [i,c] of commands.entries())assert.equal(b.choose('p'+(i+1),c),true,b.sides[i].choice.error);}
function view(b,i,log=publicLines(b)){
 const sides=[];sides[i]=b.sides[i];Object.defineProperty(sides,1-i,{get(){throw Error('private opponent side read');}});
 return buildSample({b:{sides,dex:b.dex},i,ownTeam:teams[i],revision:b.turn,lines:log});
}
for(const [pin,dir,profile] of pins)test(pin+': one-HP Sash survivor acts, protects, switches, returns, then really faints',()=>{
 const e=new Simulator(dir,'gen9championsvgc2026regmd',profile),b=new e.sim.Battle({formatid:e.format().id,
  seed:[41,7,9,12],send(){},p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])}});
 try{
  step(b,'team 1234','team 1234');
  step(b,'move 1, move 1','move 1 1, move 1');
  const original=b.p1.active[0],log=publicLines(b);
  assert.equal(original.hp,1);assert.ok(original.maxhp>200);
  const hit=log.indexOf('|-damage|p1a: Rampardos|1/100');
  assert.equal(log[hit-1],'|-enditem|p1a: Rampardos|Focus Sash');
  assert.ok(log.slice(hit+1).some(x=>x.startsWith('|move|p1a: Rampardos|Rock Slide|')));
  for(const phase of ['after hit','after Protect']){
   if(phase==='after Protect'){
    step(b,'move 2, move 1','move 1 1, move 1');
    assert.ok(publicLines(b).includes('|-activate|p1a: Rampardos|move: Protect'));
   }
   for(const i of [0,1]){
    const {sample:s,pub,unsupported}=view(b,i);assert.equal(unsupported,null);
    const side=i?'opponent':'own',r=s.ledger.pokemon[side].rampardos;
    assert.equal(r.fainted,false);assert.equal(r.confirmed_faint,false);
    assert.ok(!describeTarget(pub,'p1a',!i).includes('fainted'));
    if(i){assert.equal(r.hp,.01);assert.equal(r.one_hp_from_sash,true);}
    const req={joint:true,scenarios:[structuredClone(s.scenario)],ledger:structuredClone(s.ledger)};
    if(i)delete req.ledger.pokemon.opponent.rampardos.one_hp_from_sash;
    const fixed=correctForecast(req,s);assert.ok(fixed);
    const w=createPosition(e,fixed.scenarios[0],fixed.ledger);
    try{
     const who=w.sides[i],m=who.active.find(x=>x.species.id==='rampardos');
     assert.equal(m.hp,1);assert.equal(m.fainted,false);assert.equal(m.item,'');
     assert.match(who.activeRequest.side.pokemon.find(x=>x.ident.endsWith('Rampardos')).condition,/^1\//);
     const legal=arenaLegal(e,w,i);assert.ok(legal.some(cmd=>cmd.startsWith('move ')));
     assert.ok(arenaLegal(e,w,1-i).some(cmd=>cmd.split(',')[0].endsWith(' 1')));
    }finally{w.destroy();}
   }
  }
  // Genuine switch-out and opponent re-entry. The reserve stays alive; no
  // post-switch exact HP claim from an opponent's rounded readout alone.
  step(b,'switch 3, move 1','switch 3, move 1');
  assert.equal(b.p1.pokemon.find(m=>m.species.id==='rampardos').hp,1);
  for(const i of [0,1]){
   const s=view(b,i).sample,k=i?'opponent':'own';assert.equal(s.ledger.pokemon[k].rampardos.fainted,false);
   assert.ok(s.scenario.bench[k].some(m=>m.species==='rampardos'));
   assert.ok(!s.ledger.pokemon[k].rampardos.one_hp_from_sash);
  }
  step(b,'switch 3, move 1','switch 3, move 1');
  assert.equal(b.p1.active[0],original);assert.equal(original.hp,1);
  assert.equal(view(b,1).sample.scenario.opponent[0].species,'rampardos');
  step(b,'move 1, move 1','move 1 1, move 1');
  assert.ok(publicLines(b).includes('|faint|p1a: Rampardos'));assert.equal(original.hp,0);assert.ok(original.fainted);
  assert.equal(b.p1.requestState,'switch');const legal=arenaLegal(e,b,0);
  assert.ok(legal.length>0&&legal.every(x=>x.startsWith('switch ')));
  step(b,legal[0]);
  for(const i of [0,1]){
   const s=view(b,i).sample,k=i?'opponent':'own';assert.ok(s.ledger.pokemon[k].rampardos.confirmed_faint);
   assert.ok(!s.ledger.pokemon[k].rampardos.one_hp_from_sash);
   assert.ok(![...s.scenario[k],...s.scenario.bench[k]].some(m=>m.species==='rampardos'));
  }
 }finally{b.destroy();}
});
for(const [pin,dir,profile] of pins)test(pin+': spectator HP evidence distinguishes rounding, item removal, healing and faint',()=>{
 const e=new Simulator(dir,'gen9championsvgc2026regmd',profile),dex=e.sim.Dex.mod('champions');
 const a='p2a: Rampardos',b='p2b: Vaporeon';
 const base=['|switch|'+a+'|Rampardos, L50|100/100','|switch|'+b+'|Vaporeon, L50|100/100','|turn|1','|move|p1a: Lucario|Close Combat|'+a];
 const sash='|-enditem|'+a+'|Focus Sash',hit='|-damage|'+a+'|1/100';
 function hp(...events){const v=reduce(dex,[...base,...events],0,teams[0]);return v.records.p2.rampardos;}
 assert.equal(hp(sash,hit).sashOne,true);
 for(const events of [[hit],[sash+'|[from] move: Knock Off',hit],[sash.replace(a,b),hit],
  [sash,'|upkeep',hit],[sash,hit,'|-heal|'+a+'|1/100'],[sash,hit,'|-sethp|'+a+'|1/100']]){
  const r=hp(...events);assert.equal(r.fainted,false);assert.ok(!r.sashOne);
 }
 for(const unknown of ['0','0/100']){
  const zero='|-damage|'+a+'|'+unknown;
  assert.ok(normalize([...base,zero]).issues.length);assert.equal(hp(zero).fainted,false);
 }
 // Both targets of native Pain Split can have a color suffix plus status.
 const dual=normalize([...base,sash,hit,'|-sethp|'+a+'|20/100y par|'+b+'|50/100g brn']);
 assert.deepEqual(dual.issues,[]);assert.equal(dual.raw.p2b.hp,'50/100g brn');
 const records=reduce(dex,dual.lines,0,teams[0]).records.p2;
 assert.equal(records.rampardos.hp,.2);assert.equal(records.rampardos.status,'par');assert.ok(!records.rampardos.sashOne);
 assert.equal(records.vaporeon.hp,.5);assert.equal(records.vaporeon.status,'brn');
 assert.deepEqual(normalize([...base,'|-damage|'+a+'|0 fnt','|faint|'+a]).issues,[]);
 assert.equal(hp(sash,hit,'|-damage|'+a+'|0 fnt').fainted,true);
});
