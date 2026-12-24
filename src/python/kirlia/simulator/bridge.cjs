'use strict';

// This bridge is deliberately tied to one audited simulator revision. Its
// internal APIs (serialization, requests, choice validation) are not semver-stable.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const readline = require('node:readline');

const REVISION = '1242c1e2d9763ba5b85d33f13aecb89bae19ae3d';
const FORMAT = 'gen9championsvgc2026regmc';
const LIVE_MD = '7aa073fb2e466ad984fa24619312f87e42543a46';
const RUNTIMES = {
  [FORMAT]: {revision: REVISION, patch: '1.2.2', regulation: 'M-C'},
  gen9championsvgc2026regmd: {revision: '362d3972f02ecc7a1cf69de7d4415e37754202df', patch: '1.3.0', regulation: 'M-D'},
};
const copy = value => JSON.parse(JSON.stringify(value));

function loadSimulator(directory, format, revision) {
  const root = path.resolve(directory);
  if (format === FORMAT) {
    const marker = JSON.parse(fs.readFileSync(path.join(root, 'kirlia-runtime.json'), 'utf8'));
    if (marker.revision !== revision) throw new Error('Simulator marker revision mismatch');
  }
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8', windowsHide: true}).trim();
  if (head !== revision) throw new Error(`Simulator revision mismatch for ${format}`);
  execFileSync('git', ['diff', '--quiet', 'HEAD', '--', 'sim', 'data', 'lib', 'config/formats.ts'], {cwd: root, windowsHide: true});
  return require(path.join(root, 'dist/sim/index.js'));
}

function permutations(values, count) {
  if (!count) return [[]];
  return values.flatMap(value => permutations(values.filter(other => other !== value), count - 1).map(tail => [value, ...tail]));
}

class Simulator {
  constructor(directory, format = FORMAT, profile = 'baseline') {
    this.runtime = RUNTIMES[format];
    if (!this.runtime) throw new Error(`Unsupported format: ${format}`);
    if (profile === 'live-md' && this.runtime.regulation === 'M-D') {
      this.runtime = {...this.runtime, revision: LIVE_MD, live: true};
    } else if (profile !== 'baseline') throw Error('Unsupported simulator profile');
    this.formatId = format;
    this.sim = loadSimulator(directory, format, this.runtime.revision);
    this.sessions = new Map();
    this.serial = 0;
  }

  format(format = this.formatId) {
    if (format !== this.formatId && format !== `${this.formatId}bo3`) throw new Error(`Unsupported format: ${format}`);
    const resolved = this.sim.Dex.formats.get(format);
    if (!resolved.exists || resolved.gameType !== 'doubles' || resolved.mod !== 'champions') throw new Error('Pinned VGC format is unavailable');
    return resolved;
  }

  team(input, format = this.formatId) {
    this.format(format);
    const team = typeof input === 'string' ? this.sim.Teams.import(input) : copy(input);
    if (!Array.isArray(team)) throw new Error('Team must be a JSON array or Showdown team text');
    const problems = new this.sim.TeamValidator(format).validateTeam(team) || [];
    return {valid: !problems.length, problems, team};
  }

  create({teams, seed = [1, 2, 3, 4], format = this.formatId}) {
    this.format(format);
    if (!Array.isArray(seed) || seed.length !== 4 || seed.some(n => !Number.isInteger(n) || n < 0 || n > 65535)) throw new Error('Seed must contain four integers in [0, 65535]');
    if (!Array.isArray(teams) || teams.length !== 2) throw new Error('Provide exactly two teams');
    const validated = teams.map(team => this.team(team, format));
    if (validated.some(result => !result.valid)) throw new Error(validated.flatMap((r, i) => r.problems.map(p => `Player ${i + 1}: ${p}`)).join('\n'));
    const battle = new this.sim.Battle({formatid: format, seed, send() {},
      p1: {name: 'Player 1', team: validated[0].team}, p2: {name: 'Player 2', team: validated[1].team},
    });
    const id = `battle-${++this.serial}`;
    this.sessions.set(id, {battle, sheets: validated.map(result => result.team.map(mon => ({
      species: mon.species, item: mon.item, ability: mon.ability, moves: mon.moves,
    }))), format, seed});
    return this.state(id);
  }

  get(id) {
    const session = this.sessions.get(id);
    if (!session) throw new Error('Unknown battle session');
    return session;
  }

  clone(battle) {
    // toJSON intentionally returns the live log array and set references. A
    // JSON round trip is essential: passing that object directly aliases games.
    const cloned = this.sim.Battle.fromJSON(JSON.stringify(battle.toJSON()));
    cloned.send = () => {};
    return cloned;
  }

  legal(battle, index) {
    if (battle.ended) return [];
    const original = battle.sides[index];
    const request = original.activeRequest;
    if (!request || request.wait) return [];
    // Enumeration never probes or mutates the live game.
    const probe = this.clone(battle);
    const side = probe.sides[index];
    let candidates;
    if (request.teamPreview) {
      const count = request.maxChosenTeamSize || side.pickedTeamSize();
      candidates = permutations(request.side.pokemon.map((_, i) => i + 1), count).map(order => `team ${order.join('')}`);
    } else if (this.runtime.live) {
      if (request.side.id !== original.id) throw Error('Wrong seat in move request');
      candidates = require('./live-menu.cjs').menu(request);
    } else {
      const pokemon = request.side.pokemon;
      const bench = pokemon.map((mon, i) => (!mon.active && !mon.condition.endsWith(' fnt') ? `switch ${i + 1}` : null)).filter(Boolean);
      const slots = side.active.map((mon, slot) => {
        if (request.forceSwitch) return request.forceSwitch[slot] ? [...bench, 'pass'] : ['pass'];
        if (!mon || mon.fainted || mon.volatiles.commanding) return ['pass'];
        const active = request.active[slot];
        const options = [];
        for (const [i, move] of active.moves.entries()) {
          if (move.disabled) continue;
          const targets = probe.actions.targetTypeChoices(move.target) ? [-2, -1, 1, 2].filter(loc => probe.validTargetLoc(loc, mon, move.target)) : [0];
          const changes = ['', ...(active.canMegaEvo ? [' mega'] : []), ...(active.canMegaEvoX ? [' megax'] : []), ...(active.canMegaEvoY ? [' megay'] : [])];
          for (const target of targets) for (const change of changes) options.push(`move ${i + 1}${target ? ` ${target}` : ''}${change}`);
        }
        if (!active.trapped) options.push(...bench);
        return options;
      });
      candidates = slots.reduce((rows, options) => rows.flatMap(row => options.map(option => [...row, option])), [[]]).map(parts => parts.join(', '));
    }
    const accepted = [];
    for (const command of new Set(candidates)) {
      side.clearChoice();
      if (side.choose(command) && side.isChoiceDone()) accepted.push(command);
    }
    probe.destroy();
    if (!accepted.length) throw new Error(`No legal joint choices generated for ${original.id} (${original.requestState})`);
    return accepted;
  }

  state(id) {
    const {battle, format} = this.get(id);
    return {session_id: id, revision: this.runtime.revision, format, turn: battle.turn,
      phase: battle.requestState || (battle.ended ? 'ended' : 'waiting'), ended: battle.ended,
      winner: battle.ended ? (battle.winner === 'Player 1' ? 0 : battle.winner === 'Player 2' ? 1 : -1) : null,
      players: battle.sides.map((side, i) => ({request: copy(side.activeRequest), choices: this.legal(battle, i)})),
    };
  }

  advanceBattle(battle, choices) {
    const work = this.clone(battle);
    // A sole forced switch can immediately open a new two-player request. Capture
    // the original pending sides so that request is not accidentally consumed.
    const pending = work.sides.map(side => Boolean(side.requestState));
    try {
      for (let i = 0; i < 2; i++) {
        const side = work.sides[i];
        if (!pending[i]) {
          if (choices[i] !== null && choices[i] !== undefined) throw new Error(`Player ${i + 1} is waiting`);
          continue;
        }
        const command = choices[i];
        if (typeof command !== 'string' || !command) throw new Error(`Player ${i + 1} must submit a choice`);
        if (!work.choose(side.id, command)) throw new Error(side.choice.error || 'Invalid choice');
      }
      return work;
    } catch (error) {
      work.destroy();
      throw error;
    }
  }

  step({session_id, choices}) {
    const session = this.get(session_id);
    if (session.battle.ended) throw new Error('Battle has ended');
    if (!Array.isArray(choices) || choices.length !== 2) throw new Error('Submit a two-player choice array; use null for waiting players');
    const work = this.advanceBattle(session.battle, choices);
    session.battle.destroy();
    session.battle = work;
    return this.state(session_id);
  }

  view({session_id, side = 0}) {
    if (side !== 0 && side !== 1) throw new Error('Perspective must be 0 or 1');
    const session = this.get(session_id);
    const {battle} = session;
    const player = battle.sides[side];
    const opponent = battle.sides[1 - side];
    const publicVolatiles = new Set(['protect', 'substitute', 'confusion', 'leechseed', 'taunt', 'encore', 'disable', 'yawn', 'perishsong', 'focusenergy', 'followme', 'ragepowder', 'stockpile', 'aquaring', 'ingrain', 'twoturnmove']);
    const active = (mon, own = false) => {
      if (!mon) return null;
      const apparent = own ? mon : mon.illusion || mon;
      const health = mon.getHealth().shared.match(/^(\d+)\/(\d+)/);
      const fraction = health ? Number(health[1]) / Number(health[2]) : 0;
      return {species: apparent.species.name, hp_fraction: own ? mon.hp / mon.maxhp : fraction,
        fainted: mon.fainted, status: mon.status, boosts: copy(mon.boosts), types: apparent.getTypes(),
        volatiles: Object.keys(mon.volatiles).filter(name => own || publicVolatiles.has(name))};
    };
    const log = [];
    for (let i = 0; i < battle.log.length; i++) {
      const line = battle.log[i];
      if (line.startsWith('|split|')) {
        log.push(battle.log[i + (line === `|split|${player.id}` ? 1 : 2)]);
        i += 2;
      } else log.push(line);
    }
    return {session_id, revision: this.runtime.revision, format: session.format, turn: battle.turn,
      ended: battle.ended, winner: battle.ended ? (battle.winner === 'Player 1' ? 0 : battle.winner === 'Player 2' ? 1 : -1) : null,
      phase: player.requestState || (battle.ended ? 'ended' : 'waiting'), side,
      request: copy(player.activeRequest), choices: this.legal(battle, side),
      own_active: player.active.map(mon => active(mon, true)), opponent_active: opponent.active.map(mon => active(mon)),
      opponent_sheet: copy(session.sheets[1 - side]), weather: battle.field.weather,
      terrain: battle.field.terrain, field_effects: Object.keys(battle.field.pseudoWeather),
      log,
    };
  }

  evaluate(battle, side = 0) {
    if (battle.ended) return battle.winner === battle.sides[side].name ? 1 : battle.winner ? -1 : 0;
    const score = s => s.pokemon.reduce((sum, mon) => sum + (mon.fainted ? 0 : 0.5 + 0.5 * mon.hp / mon.maxhp), 0);
    return (score(battle.sides[side]) - score(battle.sides[1 - side])) / 4;
  }

  matrix({session_id, rows, columns, samples = 2, horizon = 1, side = 0}) {
    if (side !== 0 && side !== 1) throw new Error('Perspective must be 0 or 1');
    if (!Number.isInteger(samples) || samples < 1 || samples > 32 || !Number.isInteger(horizon) || horizon < 1 || horizon > 16) throw new Error('Invalid rollout budget');
    if (!Array.isArray(rows) || !Array.isArray(columns) || !rows.length || !columns.length || rows.length * columns.length * samples * horizon > 20000) throw new Error('Invalid matrix size or rollout budget');
    const {battle} = this.get(session_id);
    if (battle.ended) throw new Error('Cannot analyze an ended battle');
    const legalRows = new Set(this.legal(battle, side));
    const legalColumns = new Set(this.legal(battle, 1 - side));
    if (rows.some(choice => !legalRows.has(choice)) || columns.some(choice => !legalColumns.has(choice))) throw new Error('Matrix contains an illegal choice');
    const values = rows.map(row => columns.map(column => {
      let total = 0;
      for (let sample = 0; sample < samples; sample++) {
        const work = this.clone(battle);
        // Common random numbers across action pairs; never consume the live RNG.
        work.prng = new this.sim.PRNG([17, sample + 1, 2718, 3141]);
        let current = work;
        try {
          const choices = side === 0 ? [row, column] : [column, row];
          const next = this.advanceBattle(current, choices);
          current.destroy(); current = next;
          for (let depth = 1; depth < horizon && !current.ended; depth++) {
            const nextBattle = this.advanceBattle(current, current.sides.map(s => s.requestState ? 'default' : null));
            current.destroy(); current = nextBattle;
          }
          total += this.evaluate(current, side);
        } finally { current.destroy(); }
      }
      return total / samples;
    }));
    return {rows, columns, values, samples, horizon, evaluation: 'material-and-hp', information: 'complete-team-simulation'};
  }

  exportData() {
    const dex = this.sim.Dex.mod('champions');
    const validator = new this.sim.TeamValidator(this.formatId);
    const fields = (item, names) => Object.fromEntries(names.filter(name => item[name] !== undefined).map(name => [name, item[name]]));
    const callbacks = item => {
      const result = [], seen = new Set();
      const visit = (value, prefix) => {
        if (!value || typeof value !== 'object' || seen.has(value)) return;
        seen.add(value);
        for (const [name, child] of Object.entries(value)) {
          const key = prefix ? `${prefix}.${name}` : name;
          if (typeof child === 'function') result.push(key);
          else if (child && typeof child === 'object') visit(child, key);
        }
      };
      visit(item, '');
      return result.sort();
    };
    const species = dex.species.all().filter(item => item.exists && !item.isNonstandard).map(item => ({
      ...fields(item, ['id', 'name', 'num', 'baseSpecies', 'forme', 'types', 'baseStats', 'abilities', 'weightkg', 'isMega', 'requiredItem', 'tier', 'doublesTier']),
      format_legal: !validator.ruleTable.isBannedSpecies(item),
      learnset: [...dex.species.getMovePool(item.id)].filter(id => !dex.moves.get(id).isNonstandard),
    }));
    return {schema_version: 1, revision: this.runtime.revision, game: 'champions', game_version: this.runtime.patch, regulation: this.runtime.regulation,
      format: fields(this.format(), ['id', 'name', 'mod', 'gameType', 'ruleset']),
      species,
      moves: dex.moves.all().filter(item => item.exists && !item.isNonstandard).map(item => ({
        ...fields(item, ['id', 'name', 'num', 'type', 'category', 'basePower', 'accuracy', 'priority', 'target', 'flags', 'boosts', 'secondary', 'secondaries', 'status', 'volatileStatus', 'sideCondition', 'pseudoWeather', 'weather', 'terrain', 'drain', 'recoil', 'heal', 'self', 'critRatio']),
        base_pp: item.pp, battle_pp: dex.data.Scripts.calculatePP(item), callbacks: callbacks(item),
      })),
      items: dex.items.all().filter(item => item.exists && !item.isNonstandard).map(item => ({...fields(item, ['id', 'name', 'num', 'megaStone', 'megaEvolves', 'isBerry']), callbacks: callbacks(item)})),
      abilities: dex.abilities.all().filter(item => item.exists && !item.isNonstandard).map(item => ({...fields(item, ['id', 'name', 'num']), callbacks: callbacks(item)})),
      natures: dex.natures.all().map(item => fields(item, ['id', 'name', 'plus', 'minus'])),
      type_chart: dex.types.all().filter(item => item.id !== 'stellar').map(item => ({id: item.id, name: item.name, damage_taken: item.damageTaken})),
    };
  }

  dispatch(message) {
    switch (message.op) {
    case 'ping': return {revision: this.runtime.revision, format: this.format().id};
    case 'validate': return this.team(message.team, message.format);
    case 'create': return this.create(message);
    case 'state': return this.state(message.session_id);
    case 'view': return this.view(message);
    case 'step': return this.step(message);
    case 'matrix': return this.matrix(message);
    case 'export': return this.exportData();
    case 'live-model': return require('./live-model.cjs').analyzeLive(this, message);
    case 'policy-status': return require('./manual-policy.cjs').status(this);
    case 'policy-preview': return require('./manual-policy.cjs').previewPlan(this, message);
    case 'opening-check': return require('./live-model.cjs').checkOpenings(this, message);
    case 'close': { const session = this.get(message.session_id); session.battle.destroy(); this.sessions.delete(message.session_id); return {closed: true}; }
    default: throw new Error(`Unknown simulator operation: ${message.op}`);
    }
  }
}

if (require.main === module) {
  const simulator = new Simulator(process.argv[2] || process.env.KIRLIA_SHOWDOWN_PATH || path.resolve(__dirname, '../../../../out/showdown/simulator'), process.argv[3], process.argv[4]);
  const worker = simulator.runtime.live ? new (require('./live-worker.cjs').LiveWorker)(process.argv[2],simulator.formatId) : null;
  const input = readline.createInterface({input: process.stdin, crlfDelay: Infinity});
  input.on('close', () => worker?.close());
  input.on('line', async line => {
    let id = null;
    try {
      const message = JSON.parse(line); id = message.id;
      const result = worker && message.op==='live-model' && message.joint !== false ?
        await worker.run(message) : simulator.dispatch(message);
      process.stdout.write(JSON.stringify({id, ok: true, result}) + '\n');
    } catch (error) { process.stdout.write(JSON.stringify({id, ok: false, error: error.message}) + '\n'); }
  });
}

module.exports = {Simulator, REVISION, FORMAT};
