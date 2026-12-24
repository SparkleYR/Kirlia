'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {EventEmitter} = require('node:events');
const {Simulator} = require('../../src/python/kirlia/simulator/bridge.cjs');
const {LiveWorker} = require('../../src/python/kirlia/simulator/live-worker.cjs');
const {menu} = require('../../src/python/kirlia/simulator/live-menu.cjs');
const {createPosition,analyzeLive,value,liveChoices,ownChoiceKey} = require('../../src/python/kirlia/simulator/live-model.cjs');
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


const {verify}=require('../../src/python/kirlia/simulator/live-review.cjs');
const {personal}=require('../../src/python/kirlia/simulator/single-protect.cjs');
native('personal guard limit precedes the actor, shortlist, watchdog and continuation on our side',()=>{
  const team=[mon('gallade','steadfast','quickguard','wideguard','protect','swordsdance'),
    mon('gardevoir','synchronize','protect','calmmind')];
  const scenario={own:team,opponent:team,allow_mega:{}};
  const ledger={turn:4,field:{trickroom:{remaining:[1,1]}},
    pokemon:{own:{gallade:{protect_chain:2,protected_turn:3}}}};
  const b=createPosition(owner,scenario,ledger);
  try {
    const ours=liveChoices(owner,b,0,scenario);
    assert(ours.includes('move 1, move 1'));
    assert(!ours.includes('move 3, move 1'));
    assert(ours.includes('move 2, move 1'));
    assert(ours.includes('move 3, move 2'));
    assert(liveChoices(owner,b,1,scenario).includes('move 3, move 1'));
    const guard=b.p1.active[0].volatiles.stall;
    assert.equal(guard.counter,9);
    assert.equal(guard.duration,1);
    const next=owner.advanceBattle(b,['move 4, move 2','move 4, move 2']);
    try {assert.equal(next.p1.active[0].volatiles.stall,undefined);} finally {next.destroy();}
  } finally {b.destroy();}
  const emitted=[];
  const result=analyzeLive(owner,{scenarios:[scenario],ledger,depth:1},row=>emitted.push(row));
  assert(emitted.length && result.recommendations.length);
  for(const model of [result,...emitted]) for(const row of model.recommendations){
    assert(row.actions.filter(a=>personal.has(a.move)).length<=1);
  }
  const only=[mon('gallade','steadfast','protect'),mon('gardevoir','synchronize','protect')];
  assert.throws(()=>analyzeLive(owner,{scenarios:[{own:only,opponent:team}],ledger}),/policy conflict/);
});

const id=s=>s.replace(/[^a-z0-9]/gi,'').toLowerCase();
function snowFixture(reversed=false){
 const named=require('../../src/python/kirlia/resources/md-practice.json').sets.map(x=>({species:id(x.name),ability:id(x.ability),item:id(x.item),moves:x.moves.map(id),nature:x.nature,evs:Object.fromEntries(['hp','atk','def','spa','spd','spe'].map((k,i)=>[k,x.points[i]]))}));
 const [mence,incin,,,prima,sneas]=named,own=reversed?[sneas,incin]:[incin,sneas];
 // Synthetic public hypothesis, not an inference about the opponent's real sheet.
 const fros={species:'froslassmega',ability:'snowwarning',moves:['blizzard','shadowball','protect'],nature:'Timid',evs:{hp:2,spa:32,spe:32}};
 const s={own,opponent:[{...sneas,moves:['closecombat','direclaw','protect']},fros],bench:{own:[mence,prima],opponent:[]},allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:false}};
 return {scenarios:[s],ledger:{turn:2,field:{weather:{id:'snow',remaining:[3,3]}},sides:{},pokemon:{own:{incineroar:{hp:1,active_turns:1},sneasler:{hp:1,active_turns:1}},opponent:{froslassmega:{hp:1},sneasler:{hp:1,active_turns:1}}}}};
}

function reviewBoard(req,anchor,mode,deadline=performance.now()+8000) {
  const {scenarios,ledger}=req;
  const screens=scenarios.map((s,i)=>{
    const b=createPosition(owner,s,ledger,i);
    try {
      const rows=liveChoices(owner,b,0,s);
      return {commands:new Map(rows.map(cmd=>[ownChoiceKey(b,cmd),cmd]))};
    } finally {b.destroy();}
  });
  return verify({owner,scenarios,ledger,screens,review:mode,anchor,deadline,
    createPosition,liveChoices,value,ownChoiceKey});
}

native('phone defaults to switch review and honors a standard override',()=>{
  const fixture=snowFixture();
  const primary=analyzeLive(owner,{...fixture,depth:1});
  assert.equal(primary.search.review.mode,'switch-entry');
  assert(primary.search.review.complete,primary.search.review.reason);
  const plain=analyzeLive(owner,{...fixture,depth:1,review:'standard'});
  assert.equal(plain.search.review,undefined);
});

native('live native snow and optional switch review follow the entrant in either slot',()=>{
  for (const reverse of [false,true]) {
    const req=snowFixture(reverse);
    const b=createPosition(owner,req.scenarios[0],req.ledger);
    try {
      assert.equal(b.field.effectiveWeather(),'snowscape');
      assert.equal(b.field.weatherState.duration,3);
      assert.equal(req.ledger.field.weather.id,'snow');
    } finally {b.destroy();}
    const cmd=reverse?'move 4, switch 3':'switch 3, move 4';
    const result=reviewBoard(req,cmd,'switch-entry');
    assert.equal(result.complete,true,result.reason);
    assert.equal(result.changed,true);
    assert.match(result.key,/switch primarina/);
    assert(result.worlds[0].entry.uncompensated>0);
    const late=reviewBoard(req,cmd,'switch-entry',performance.now()-1);
    assert(!late.complete && !late.changed);
    const normal=reviewBoard(req,cmd,'survival');
    assert(normal.complete && !normal.changed);
    assert.equal(normal.worlds[0].entry,undefined);
  }
});

native('opt-in review accepts only complete lines and identified endgames',()=>{
  const req=snowFixture();
  const scenario=req.scenarios[0];
  assert.equal(reviewBoard(req,'move 2 2, move 4','winpath').nodes,0);
  scenario.bench.own=[];
  scenario.known_four.opponent=true;
  scenario.own= [mon('salamence','intimidate','dragonclaw','protect')];
  for (const mode of ['winpath','broader']) {
    const result=reviewBoard(req,'move 1 1, pass',mode);
    assert.equal(result.complete,true,result.reason);
    assert(result.nodes>0);
  }
});
