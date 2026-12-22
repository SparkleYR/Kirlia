'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {Simulator, REVISION} = require('../../src/python/kirlia/simulator/bridge.cjs');
const teams = require('../fixtures/vgc_teams.json');
const runtime = path.resolve('out/showdown/simulator');
const make = () => new Simulator(runtime);
const start = (s, selected = ['team 1234', 'team 1234']) => {
  const state = s.create({teams});
  return s.step({session_id: state.session_id, choices: selected});
};
const snapshot = (s, id) => JSON.stringify(s.get(id).battle.toJSON());

test('a hidden set cannot select a different follow-up until the player sees a reveal', () => {
  const {sharedFollowups} = require('../../src/python/kirlia/simulator/live-model.cjs');
  const worlds = [
    {view:'same', values:new Map([['attack',1],['protect',-1]])},
    {view:'same', values:new Map([['attack',-1],['protect',1]])},
  ];
  assert.deepEqual(sharedFollowups(worlds), [1,-1]);
  worlds[1].view='item activated';
  assert.deepEqual(sharedFollowups(worlds), [1,1]);
});

test('live confirmed bench switch executes entry abilities and resets outgoing boosts', () => {
  const {createPosition}=require('../../src/python/kirlia/simulator/live-model.cjs');
  const owner=make();
  const scenario={own:[{species:'corviknight',moves:['ironhead','protect'],ability:'pressure'}],
    opponent:[{species:'tyranitar',moves:['crunch','protect'],ability:'sandstream'}],
    bench:{opponent:[{species:'incineroar',moves:['fakeout','protect'],ability:'intimidate'}]}};
  const battle=createPosition(owner,scenario,{pokemon:{opponent:{tyranitar:{boosts:{atk:2}},incineroar:{hp:.7,status:'par'}}}});
  let work;
  try {
    assert.ok(owner.legal(battle,1).some(choice=>choice.includes('switch 3')));
    work=owner.advanceBattle(battle,['move 2, pass','switch 3, pass']);
    assert.equal(work.p2.active[0].species.id,'incineroar');
    assert.equal(work.p1.active[0].boosts.atk,-1);
    assert.equal(work.p2.pokemon.find(mon=>mon.species.id==='tyranitar').boosts.atk,0);
    assert.equal(work.p2.active[0].status,'par');
    assert.ok(work.p2.active[0].hp/work.p2.active[0].maxhp<.71);
  } finally {work?.destroy();battle.destroy();}
});

test('uses the immutable audited VGC revision and validates Champions sets', () => {
  const s = make();
  assert.equal(s.dispatch({op:'ping'}).revision, REVISION);
  assert.equal(s.team(teams[0]).valid, true);
  const bad = structuredClone(teams[0]);
  bad[0].moves[0] = 'Frobnicate';
  assert.equal(s.team(bad).valid, false);
  bad[0].species = 'Mewtwo';
  assert.equal(s.team(bad).valid, false);
});

test('preview chooses four of six and creates two active slots', () => {
  const s = make();
  const state = s.create({teams});
  assert.deepEqual(state.players.map(p => p.choices.length), [360,360]);
  const next = s.step({session_id:state.session_id, choices:['team 1234','team 1234']});
  assert.equal(next.turn, 1);
  for (const player of next.players) {
    assert.equal(player.request.side.pokemon.length, 4);
    assert.equal(player.request.active.length, 2);
    assert.ok(player.choices.length > 10);
  }
});

test('enumerating legal choices never mutates state, sets, log, or RNG', () => {
  const s = make();
  const state = start(s);
  const before = snapshot(s,state.session_id);
  s.state(state.session_id); s.view({session_id:state.session_id});
  assert.equal(snapshot(s,state.session_id), before);
});

test('invalid joint choices are atomic and duplicate switches are excluded', () => {
  const s = make();
  const state = start(s);
  const before = snapshot(s,state.session_id);
  assert.ok(!state.players[0].choices.includes('switch 3, switch 3'));
  assert.throws(() => s.step({session_id:state.session_id,choices:[state.players[0].choices[0],'switch 3, switch 3']}));
  assert.equal(snapshot(s,state.session_id), before);
});

test('Protect and Mega Evolution execute real Champions mechanics', () => {
  const s = make();
  const state = start(s);
  const battle = s.get(state.session_id).battle;
  const oldSpA = battle.p1.active[0].storedStats.spa;
  const next = s.step({session_id:state.session_id,choices:['move 4 mega, move 4','move 1, move 3']});
  const view = s.view({session_id:state.session_id});
  assert.equal(view.own_active[0].species, 'Charizard-Mega-Y');
  assert.equal(view.weather, 'sunnyday');
  assert.equal(view.own_active[0].hp_fraction, 1);
  assert.equal(view.own_active[1].hp_fraction, 1);
  assert.ok(s.get(state.session_id).battle.p1.active[0].storedStats.spa > oldSpA);
  assert.ok(!next.players[0].request.active[0].canMegaEvo);
});

test('spread moves hit both foes and respect ally type immunity', () => {
  const s = make();
  const state = start(s);
  s.step({session_id:state.session_id, choices:['move 4 mega, move 1','move 2 1, move 2 1']});
  const view = s.view({session_id:state.session_id});
  assert.equal(view.own_active[0].hp_fraction, 1);
  assert.ok(view.opponent_active.every(mon => mon.hp_fraction < 1));
});

test('perspective view exposes sheets and public HP, not opposing requests or spreads', () => {
  const s = make();
  const state = start(s);
  const view = s.view({session_id:state.session_id});
  assert.equal(view.opponent_sheet.length, 6);
  assert.ok(view.opponent_sheet.every(mon => !('evs' in mon) && !('nature' in mon)));
  assert.ok(view.opponent_active.every(mon => !('stats' in mon) && !('maxhp' in mon)));
  assert.equal(view.request.side.id,'p1');
  assert.ok(!view.log.some(line => line.startsWith('|split|')));
  assert.throws(() => s.view({session_id:state.session_id,side:2}));
});

test('rollouts do not mutate the live battle and are reproducible', () => {
  const s = make();
  const state = start(s);
  const before = snapshot(s,state.session_id);
  const input = {session_id:state.session_id, rows:state.players[0].choices.slice(0,2), columns:state.players[1].choices.slice(0,2), samples:2, horizon:2};
  assert.deepEqual(s.matrix(input),s.matrix(input));
  assert.equal(snapshot(s,state.session_id), before);
  assert.throws(() => s.matrix({...input,rows:['invalid']}));
});

test('opposing HP uses public Champions rounding and hides internal volatiles', () => {
  const s=make();
  const state=start(s);
  const mon=s.get(state.session_id).battle.p2.active[0];
  mon.hp=mon.maxhp-7;
  mon.volatiles.choicelock={id:'choicelock'};
  const visible=s.view({session_id:state.session_id}).opponent_active[0];
  assert.equal(visible.hp_fraction,Math.floor(100*mon.hp/mon.maxhp)/100);
  assert.ok(!visible.volatiles.includes('choicelock'));
});

test('complete seeded Doubles battles finish across forced switches and waits', () => {
  const replay = () => {
    const s = make();
    let state = s.create({teams,seed:[7,11,19,23]});
    for (let i=0;i<300&&!state.ended;i++) {
      const choices=state.players.map((p,side)=>p.choices.length?p.choices[(i*17+side*13)%p.choices.length]:null);
      state=s.step({session_id:state.session_id,choices});
    }
    assert.ok(state.ended, 'battle must terminate within the decision budget');
    return {winner:state.winner,turn:state.turn,log:s.view({session_id:state.session_id}).log.filter(line=>!line.startsWith('|t:|'))};
  };
  assert.deepEqual(replay(),replay());
});

test('resolved catalog applies the Champions overrides and format bans', () => {
  const s=make();
  const data=s.exportData();
  const species=Object.fromEntries(data.species.map(mon=>[mon.id,mon]));
  const moves=Object.fromEntries(data.moves.map(move=>[move.id,move]));
  assert.equal(moves.wish.battle_pp,8);
  assert.equal(moves.strengthsap.battle_pp,8);
  assert.ok(!species.politoed.learnset.includes('pound'));
  assert.ok(!species.archaludon.learnset.includes('metalburst'));
  assert.equal(species.rillaboom.format_legal,true);
  assert.ok(!species.mewtwo?.format_legal);
  assert.ok(species.charizardmegay.learnset.includes('heatwave'));
  assert.equal(data.type_chart.length,18);
});
