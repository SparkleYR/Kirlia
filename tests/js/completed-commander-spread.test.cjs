'use strict';

// Public synthetic postgame control against the pinned M-D native engine.
// A swallowed Tatsugiri occupies a doubles slot and remains invulnerable.
// The pinned engine establishes the spread modifier before its hit filter.
const test = require('node:test');
const assert = require('node:assert/strict');
const {owner, sim} = require('../../tools/strategy_eval.cjs');
const {createPosition, analyzeLive} = require('../../src/python/kirlia/simulator/live-model.cjs');
const {publicLines} = require('../../tools/offline_arena.cjs');

const mon = (species, ability, moves, evs = {}) => ({
  species, ability, moves, evs, item: '', nature: 'Modest'
});
function fixture(attacker, linked) {
  const a = attacker === 0 ? 'own' : 'opponent';
  const z = attacker === 0 ? 'opponent' : 'own';
  const primarina = mon('primarina', 'liquidvoice', ['hypervoice', 'moonblast', 'protect'], {hp: 32, spa: 32, spe: 2});
  const milotic = mon('milotic', 'competitive', ['protect']);
  const dondozo = mon('dondozo', 'unaware', ['protect', 'curse'], {hp: 32, spd: 32, spe: 2});
  const tatsugiri = mon('tatsugiri', 'commander', ['protect']);
  return {
    scenario: {
      [a]: [primarina, milotic],
      [z]: linked ? [dondozo, tatsugiri] : [dondozo],
      allow_mega: {own: false, opponent: false}
    },
    ledger: {
      turn: 3,
      pokemon: {
        [a]: {},
        [z]: {dondozo: {boosts: {atk: 2, def: 2, spa: 2, spd: 2, spe: 2}}}
      },
      interactions: linked ? {[z]: {host: 'dondozo', partner: 'tatsugiri'}} : {}
    }
  };
}
function execute(attacker, linked) {
  const {scenario, ledger} = fixture(attacker, linked);
  const b = createPosition(owner, scenario, ledger);
  try {
    const defender = 1 - attacker;
    const foes = b.sides[defender].active;
    assert.equal(Boolean(foes[1].volatiles.commanding), linked);
    assert.equal(Boolean(foes[1].fainted), !linked);
    assert.ok(owner.legal(b, defender).every(cmd => cmd.endsWith(', pass')));
    const before = foes.map(m => m.hp);
    const commands = attacker === 0
      ? ['move 1, move 1', 'move 2, pass']
      : ['move 2, pass', 'move 1, move 1'];
    for (const [seat, cmd] of commands.entries()) {
      assert.ok(owner.legal(b, seat).includes(cmd), cmd);
    }
    b.prng = new sim.PRNG([47, 373, 211, 829]);
    const next = owner.advanceBattle(b, commands);
    try {
      const lines = publicLines(next);
      const move = lines.find(l => l.startsWith('|move|') && l.includes('|Hyper Voice|'));
      assert.ok(move);
      const hitSlot = 'p' + (defender + 1) + 'a';
      if (linked) {
        assert.ok(move.endsWith('|[spread] ' + hitSlot));
        assert.ok(lines.some(l => l.startsWith('|-miss|') && l.endsWith('Tatsugiri')));
      } else {
        assert.ok(!move.includes('[spread]'));
      }
      const after = next.sides[defender].active.map(m => m.hp);
      assert.equal(after[1], before[1]);
      return before[0] - after[0];
    } finally {
      next.destroy();
    }
  } finally {
    b.destroy();
  }
}
for (const attacker of [0, 1]) {
  test('Commander spread invulnerability and native damage, attacker seat ' + (attacker + 1), () => {
    assert.equal(execute(attacker, true), 17);
    assert.equal(execute(attacker, false), 23);
  });
  test('Completed linked board excludes swallowed combatant from damage and action-speed rows, attacker seat ' + (attacker + 1), () => {
    const {scenario, ledger} = fixture(attacker, true);
    const result = analyzeLive(owner, {scenarios: [scenario], ledger, joint: false, depth: 1});
    const table = result.scenarios[0];
    assert.ok(!table.damage.some(row => row.target === 'tatsugiri' || row.actor === 'tatsugiri'));
    assert.ok(!table.speeds.some(row => row.actor === 'tatsugiri'));
    const attacks = table.damage.filter(row => row.side === attacker && row.actor === 'primarina');
    assert.deepEqual(attacks.map(row => [row.move, row.target]), [['hypervoice', 'dondozo'], ['moonblast', 'dondozo']]);
    assert.equal(attacks[0].type, 'Water');
    assert.ok(attacks[0].min > 0);
    assert.ok(attacks[0].max < attacks[1].min);
  });
}
