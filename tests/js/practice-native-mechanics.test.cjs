'use strict';
// Native simulator as labelled ground truth, never opponent Side as input.
const test=require('node:test'),assert=require('node:assert/strict');
const {owner,sim,step}=require('../../tools/strategy_eval.cjs');
const {publicLines}=require('../../tools/offline_arena.cjs');
const {buildSample,correctForecast}=require('../../tools/recovery_projection.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {runPolicy}=require('../../tools/recovery_actor_policy.cjs');
const mon=(species,ability,moves,item='')=>({species,item,ability,moves,nature:'Serious',level:50,evs:{hp:32,spe:32,atk:2}});
const mil=mon('Milotic','Competitive',['recover','protect']),vap=mon('Vaporeon','Water Absorb',['haze','protect']);
const filler=[mon('Sylveon','Pixilate',['protect']),mon('Gengar','Cursed Body',['protect']),mon('Scizor','Technician',['protect']),mon('Dragonite','Multiscale',['protect'])];
const sze=mon('Sneasler','Unburden',['fakeout','closecombat','protect'],'White Herb');
const whim=mon('Whimsicott','Prankster',['tailwind','encore','protect']);
const heat=mon('Heatran','Flash Fire',['protect','flashcannon']);
const team=(a,b)=>[a,b,...filler];
function game(a,b,run,seed=[1,2,3,4]){
 const x=new sim.Battle({formatid:owner.format().id,seed,send(){},p1:{name:'A',team:structuredClone(a)},p2:{name:'B',team:structuredClone(b)}});
 try{step(x,['team 1234','team 1234']);run(x,[a,b]);}finally{x.destroy();}
}
function views(b,teams,fn){
 const log=publicLines(b);
 for(const i of [0,1]){
  const sides=[];sides[i]=b.sides[i];Object.defineProperty(sides,1-i,{get(){throw Error('Private foe Side accessed');}});
  const {sample,unsupported}=buildSample({b:{sides,dex:b.dex},i,ownTeam:teams[i],revision:b.turn,lines:log});
  assert.ok(sample);assert.equal(unsupported,null);fn(sample,i);
 }
}
function rebuilt(sample,fn){
 const w=createPosition(owner,sample.scenario,sample.ledger);try{fn(w);}finally{w.destroy();}
}
const ids=(b,i)=>b.sides[i].activeRequest.active[0].moves.filter(m=>!m.disabled).map(m=>m.id);
test('Fake Out Encore: first changed action fails, two forced Struggles, then native menu returns',()=>{
 game(team(sze,mil),team(whim,vap),(b,teams)=>{
  step(b,['move 1 2, move 1','move 1, move 1']);
  step(b,['move 2 2, move 1','move 2 1, move 1']);
  const log=publicLines(b),t2=log.slice(log.indexOf('|turn|2'));
  assert.ok(t2.includes('|-start|p1a: Sneasler|Encore'));
  assert.ok(t2.some(l=>l.startsWith('|move|p1a: Sneasler|Fake Out|')));
  assert.ok(t2.includes('|-fail|p1a: Sneasler'));
  for(const turn of [3,4]){
   assert.deepEqual(ids(b,0),['struggle']);assert.equal(b.p1.active[0].volatiles.encore.move,'fakeout');
   assert.equal(b.p1.active[0].volatiles.encore.duration,5-turn);
   views(b,teams,(s,i)=>{
    const lock=s.ledger.pokemon[i?'opponent':'own'].sneasler.volatiles.encore;
    assert.equal(lock.move,'fakeout');assert.deepEqual(lock.remaining,[5-turn,5-turn]);
    if(turn===4&&!i){
     // Isolate a last-pair no-switch continuation for the actual offline
     // actor worker. All proposed Sneasler actions must use Struggle.
     const sc=structuredClone(s.scenario);sc.bench.own=[];
     const out=runPolicy({joint:true,scenarios:[sc],ledger:s.ledger},'recovery-seed',()=>{},{maxChoose:480,softMs:3000});
     assert.ok(out.complete);assert.ok(out.actions[0].slate.length>0);
     for(const row of out.actions[0].slate)assert.equal(row.find(a=>a.actor==='sneasler').move,'struggle');
    }
    rebuilt(s,w=>{
     assert.deepEqual(ids(w,i),['struggle']);assert.equal(w.sides[i].active[0].volatiles.encore.duration,5-turn);
     // Alternative switches still exist if the trainer has known reserves.
     if(!i)assert.ok(owner.legal(w,0).some(c=>c.startsWith('switch ')));
    });
   });
   step(b,['move 1, move 1','move 1, move 1']);
  }
  assert.equal(publicLines(b).filter(l=>l.startsWith('|move|p1a: Sneasler|Struggle|')).length,2);
  assert.ok(publicLines(b).includes('|-end|p1a: Sneasler|Encore'));
  views(b,teams,(s,i)=>rebuilt(s,w=>{assert.equal(w.sides[i].active[0].volatiles.encore,undefined);assert.ok(ids(w,i).includes('closecombat'));}));
 });
});
test('Encore after a faster move: three remaining at next menu, invalid witness fails closed, switching clears lock',()=>{
 const slowWhim=mon('Whimsicott','Infiltrator',['tailwind','encore','protect']);
 game(team(sze,mil),team(slowWhim,vap),(b,teams)=>{
  step(b,['move 1 2, move 1','move 2 1, move 1']);
  assert.equal(b.p1.active[0].volatiles.encore.duration,3);
  views(b,teams,(s,i)=>{
   const k=i?'opponent':'own',lock=s.ledger.pokemon[k].sneasler.volatiles.encore;
   assert.deepEqual(lock.remaining,[3,3]);
   rebuilt(s,w=>{assert.equal(w.sides[i].active[0].volatiles.encore.duration,3);assert.deepEqual(ids(w,i),['struggle']);});
   const bad=structuredClone(s);bad.ledger.pokemon[k].sneasler.volatiles.encore.move='';
   assert.throws(()=>createPosition(owner,bad.scenario,bad.ledger),/Unverifiable offline Encore/);
  });
  step(b,['switch 3, move 1','move 1, move 1']);
  assert.equal(b.p1.pokemon.find(p=>p.species.id==='sneasler').volatiles.encore,undefined);
  views(b,teams,(s,i)=>assert.equal(s.ledger.pokemon[i?'opponent':'own'].sneasler.volatiles.encore,undefined));
 });
});
test('native consecutive Protect success, failure reset, success, stacked success; both viewers and after interruption',()=>{
 game(team(heat,mil),team(vap,whim),(b,teams)=>{
  const truth=[];
  for(let t=1;t<=7;t++){
   step(b,['move 1, move 1','move 1, move 1']);
   const stall=b.p1.active[0].volatiles.stall;truth.push(stall?.counter||0);
   views(b,teams,(s,i)=>{
    const k=i?'opponent':'own',m=s.ledger.pokemon[k].heatran;
    assert.equal(m.protect_chain||0,stall?Math.round(Math.log(stall.counter)/Math.log(3)):0);
    const req={joint:true,ledger:structuredClone(s.ledger),scenarios:[structuredClone(s.scenario)]};
    if(!stall&&i){Object.assign(req.ledger.pokemon[k].heatran,{protect_chain:3,protected_turn:b.turn-1});
     const fixed=correctForecast(req,s);assert.ok(fixed);assert.equal(fixed.ledger.pokemon[k].heatran.protect_chain,undefined);}
    rebuilt(s,w=>{const a=w.sides[i].active[0].volatiles.stall;assert.equal(a?.counter,stall?.counter);assert.equal(a?.duration,stall?.duration);
     if(t===1&&!i){step(w,['move 2 1, move 1',owner.legal(w,1)[0]]);assert.equal(w.p1.active[0].volatiles.stall,undefined);}
    });
   });
  }
  // Exact RNG sequence as well as independent semantic assertion of reset.
  assert.ok(truth.some((v,i)=>i>=2&&v===3&&truth[i-1]===0&&truth[i-2]>=3),JSON.stringify(truth));
  assert.ok(truth.includes(9),JSON.stringify(truth));
 });
});
for(const [item,turns] of [['Light Clay',8],['Focus Sash',5]]){
 test('Aurora Veil, '+item+': exact native duration, public hidden-item interval, explicit expiry',()=>{
  const a=team(mon('Ninetales-Alola','Snow Warning',['auroraveil','protect'],item),mil);
  game(a,team(vap,whim),(b,teams)=>{
   for(let n=1;n<=turns;n++){
    step(b,[n===1?'move 1, move 1':'move 2, move 1','move 1, move 1']);
    const native=b.p1.sideConditions.auroraveil?.duration;
    assert.equal(native,n<turns?turns-n:undefined);
    views(b,teams,(s,i)=>{
     const effect=s.ledger.sides[i?'opponent':'own'].auroraveil;
     if(!native){assert.equal(effect,undefined);return;}
     if(!i)assert.deepEqual(effect.remaining,[native,native]);
     else if(n<5)assert.deepEqual(effect.remaining,[5-n,8-n]);
     else assert.deepEqual(effect.remaining,[8-n,8-n]);
    });
   }
   assert.equal(publicLines(b).filter(l=>l.includes('|-sideend|')&&l.includes('Aurora Veil')).length,1);
  });
 });
}
test('known held Mega Stone rules out extended Veil even from opposing public perspective',()=>{
 const ice=mon('Froslass','Cursed Body',['auroraveil','protect'],'Froslassite');
 game(team(ice,mil),team(vap,whim),(b,teams)=>{
  step(b,['move 1 mega, move 1','move 1, move 1']);assert.equal(b.p1.sideConditions.auroraveil.duration,4);
  views(b,teams,(s,i)=>assert.deepEqual(s.ledger.sides[i?'opponent':'own'].auroraveil.remaining,[4,4]));
 });
});
test('Wholly public confirmed Commander link survives hydration; duplicated alternate form in forecast is rejected',()=>{
 const host=mon('Dondozo','Unaware',['curse','protect']),fish=mon('Tatsugiri-Droopy','Commander',['dracometeor','protect']);
 game(team(host,fish),team(vap,whim),(b,teams)=>{
  views(b,teams,(s,i)=>{
   const key=i?'opponent':'own',pair=s.ledger.interactions[key];assert.equal(pair.host,'dondozo');assert.equal(pair.partner,'tatsugiridroopy');
   rebuilt(s,w=>{assert.ok(w.sides[i].active[1].volatiles.commanding);assert.ok(owner.legal(w,i).every(l=>l.endsWith(', pass')));});
   if(!i)return;
   const mixed=buildSample({b,i,ownTeam:teams[i],revision:b.turn,
    lines:[...publicLines(b),'|switch|p1b: Unknown|Tatsugiri, L50|100/100']});
   assert.equal(mixed.sample,null);assert.match(mixed.unsupported,/same-species/);
   const req={joint:true,ledger:structuredClone(s.ledger),scenarios:[structuredClone(s.scenario)]};
   assert.ok(correctForecast(req,s));const dup=req.scenarios[0].opponent.find(m=>m.species==='tatsugiridroopy');
   req.scenarios[0].bench.opponent=[{...dup}];assert.equal(correctForecast(req,s),null);
   // Even if both names have public legal ability rows (base-form preview
   // versus revealed NPC form), the Species Clause family is the same.
   const aliases={...s,public_species_families:{...s.public_species_families,tatsugiri:'tatsugiri'},
    public_ability_options:{...s.public_ability_options,tatsugiri:s.public_ability_options.tatsugiridroopy}};
   req.scenarios[0].bench.opponent=[{...dup,species:'tatsugiri'}];assert.equal(correctForecast(req,aliases),null);
  });
 });
});
test('native White Herb after Close Combat: consumed, both negative stages cleared, Unburden conditional on ability',()=>{
 game(team(sze,mil),team(vap,whim),(b,teams)=>{
  step(b,['move 2 1, move 1','move 2, move 1']);
  // Protect prevented the first attack: no stat drop/item consumption.
  assert.equal(b.p1.active[0].item,'whiteherb');
  step(b,['move 2 1, move 1','move 1, move 1']);
  const m=b.p1.active[0],lines=publicLines(b);
  assert.equal(m.item,'');assert.ok(m.volatiles.unburden);
  const loss=lines.indexOf('|-enditem|p1a: Sneasler|White Herb'),reset=lines.indexOf('|-clearnegativeboost|p1a: Sneasler|[silent]');
  assert.ok(loss>=0&&reset>loss);
  assert.deepEqual([m.boosts.def,m.boosts.spd],[0,0]);
  views(b,teams,(s,i)=>{
   const k=i?'opponent':'own',rec=s.ledger.pokemon[k].sneasler;assert.equal(rec.item_active,false);
   assert.deepEqual([rec.boosts.def||0,rec.boosts.spd||0],[0,0]);assert.ok(rec.volatiles.itemlost);
   for(const ability of ['unburden','poisontouch']){
    const a=structuredClone(s);a.scenario[k][0].ability=ability;
    rebuilt(a,w=>{const p=w.sides[i].active[0];assert.equal(!!p.volatiles.unburden,ability==='unburden');
     assert.deepEqual([p.boosts.def,p.boosts.spd],[0,0]);});
   }
  });
 });
});
