'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {EventEmitter} = require('node:events');
const {Simulator} = require('../../src/python/kirlia/simulator/bridge.cjs');
const {LiveWorker} = require('../../src/python/kirlia/simulator/live-worker.cjs');
const {menu} = require('../../src/python/kirlia/simulator/live-menu.cjs');
const {createPosition,analyzeLive} = require('../../src/python/kirlia/simulator/live-model.cjs');
const root = 'out/engine/md-live/upstream';
const owner = fs.existsSync(root+'/dist/sim/index.js') &&
  new Simulator(root,'gen9championsvgc2026regmd','live-md');
const native = (title,fn)=>test(title,{skip:!owner},fn);
const mon = (species,ability,...moves)=>({species,ability,moves});

native('reply search includes team guards paired with first-turn attacks',()=>{
  const own = [mon('rillaboom','grassysurge','fakeout','woodhammer'),
    mon('salamence','intimidate','hypervoice','protect')];
  for (const [guard, attack, guardMove, attackMove] of [
    [mon('talonflame','galewings','quickguard','tailwind'),mon('golisopod','emergencyexit','firstimpression','leechlife'),
      'quickguard','firstimpression'],
    [mon('pelipper','drizzle','wideguard','hurricane'),mon('incineroar','intimidate','fakeout','flareblitz'),
      'wideguard','fakeout'],
  ]) {
    const scenario = {own,opponent:[guard,attack]};
    const ledger = {turn:1,pokemon:{opponent:{[attack.species]:{active_turns:0}}}};
    const model = analyzeLive(owner,{scenarios:[scenario],ledger,joint:true,depth:1});
    const responses = model.scenarios[0].responses;
    assert(responses.some(r=>r.actions.some(a=>a.move===guardMove) && r.actions.some(a=>a.move===attackMove)),
      guardMove+' and '+attackMove);
  }
});

test('visible menu handles a shared bench, trapping, Mega, and revival',()=>{
  const active = {moves:[{target:'self'},{target:'normal',disabled:true}],canMegaEvo:true};
  const pokemon = [{active:true},{active:true},{}];
  const r = {side:{pokemon},active:[active,{...active,trapped:true}]};
  assert.deepEqual(menu(r),['move 1 mega, move 1','move 1, move 1','move 1, move 1 mega',
    'switch 3, move 1','switch 3, move 1 mega']);
  r.forceSwitch=[true,true];
  assert.deepEqual(menu(r),['pass, switch 3','switch 3, pass']);
  r.forceSwitch=[false,true];
  pokemon[1].reviving=true;
  pokemon.push({condition:'0 fnt'});
  assert.deepEqual(menu(r),['pass, switch 4']);
});

test('watchdog returns only the current legal fallback and ignores a retired thread',async()=>{
  const workers=[];
  const service=new LiveWorker(null,null,()=>{
    const worker=new EventEmitter();
    worker.terminate=()=>{};
    worker.postMessage=({id})=>worker.emit('message',{id,fallback:{id,policy:{}}});
    workers.push(worker);
    return worker;
  });
  const r=await service.run({id:1,budget_ms:100});
  assert.equal(r.id,1);
  assert.match(r.policy.reason,/deadline/);
  const next=service.run({id:2});
  workers[0].emit('message',{id:2,result:'expired'});
  workers[1].emit('message',{id:1,result:'stale'});
  workers[1].emit('message',{id:2,result:'fresh'});
  assert.equal(await next,'fresh');
  service.close();
});

native('Commander spread damage matches a lone host on both sides',()=>{
  for (const side of ['own','opponent']) {
    const foe=side==='own'?'opponent':'own';
    const hit=(partner,linked)=>{
      const scenario={[side]:[mon('primarina','liquidvoice','hypervoice')],
        [foe]:[mon('dondozo','unaware','protect'),...partner]};
      const ledger={turn:3,pokemon:{[foe]:{dondozo:{boosts:{spd:2}}}},
        interactions:linked?{[foe]:{host:'dondozo',partner:'tatsugiri'}}:{}};
      const table=analyzeLive(owner,{scenarios:[scenario],ledger,joint:false}).scenarios[0];
      assert(!table.damage.some(r=>r.target==='tatsugiri'));
      return table.damage.find(r=>r.target==='dondozo').max;
    };
    const solo=hit([],false);
    assert.equal(hit([mon('tatsugiri','commander','protect')],true),solo);
    assert(hit([mon('milotic','competitive','protect')],false)<solo);
  }
});

native('Protean and Libero stay consumed and native typing controls Fire Spin trapping',()=>{
  for (const [species,ability] of [['greninja','protean'],['cinderace','libero']]) {
    const scenario={own:[mon(species,ability,'protect')],opponent:[mon('charizard','blaze','firespin')],
      bench:{own:[mon('milotic','competitive','protect')]}};
    for (const type of ['Ice','Ghost']) {
      const ledger={turn:2,pokemon:{own:{[species]:{volatiles:{
        typechange:{ability,type,consumed:true},partiallytrapped:{actor:'charizard',side:'opponent',
          remaining:[4,5],divisors:[6,8],move:'firespin'}}}}}};
      const b=createPosition(owner,scenario,ledger,3);
      try {
        const actor=b.p1.active[0];
        assert.deepEqual(actor.getTypes(),[type]);
        assert.equal(actor.abilityState[ability],true);
        assert.equal(actor.volatiles.partiallytrapped.boundDivisor,8);
        assert.equal(actor.volatiles.partiallytrapped.duration,5);
        assert.equal(owner.legal(b,0).some(x=>x.startsWith('switch')),type==='Ghost');
      } finally {b.destroy();}
    }
  }
});

native('Fire Boost requires activation and survives a same-entry Mega ability change',()=>{
  function boosted(species,ability,source){
    const scenario={own:[mon(species,ability,'heatwave')],opponent:[mon('milotic','competitive','protect')]};
    const ledger={turn:2,pokemon:{own:{[species]:{volatiles:{flashfire:{source}}}}}};
    const b=createPosition(owner,scenario,ledger);
    try {return !!b.p1.active[0].volatiles.flashfire;} finally {b.destroy();}
  }
  assert(!boosted('heatran','flashfire','unverified'));
  assert(boosted('heatran','flashfire','observed fire power banner'));
  assert(boosted('heatranmega','watercompaction','observed fire power banner'));
});
