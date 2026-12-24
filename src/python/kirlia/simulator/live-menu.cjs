'use strict';

// Reconstruct candidates from the requested seat alone. A hidden restriction
// may still cause a rejection when a synthetic world validates the command.
const fainted = mon => String(mon.condition).endsWith(' fnt');
const pairs = slots => slots[0].flatMap(a => slots[1].map(b => [a,b]));
const switches = pair => pair.filter(cmd => cmd.startsWith('switch '));

function locations(target, slot) {
  const ally = slot ? -1 : -2;
  switch (target) {
  case 'normal': case 'any': return [ally,1,2];
  case 'adjacentFoe': return [1,2];
  case 'adjacentAlly': return [ally];
  case 'adjacentAllyOrSelf': return [ally,-1-slot];
  default: return [null];
  }
}

function replacements(force, mons, bench) {
  const reviving = force.findIndex((forced,i) => forced && mons[i].reviving);
  if (reviving !== -1) {
    if (force.filter(Boolean).length !== 1) throw Error('Unsupported joint revival request');
    const choices = mons.flatMap((mon,i) => fainted(mon) ? ['switch '+(i+1)] : []);
    if (!bench.length) choices.push('pass');
    return choices.map(cmd => reviving ? 'pass, '+cmd : cmd+', pass');
  }
  const needed = Math.min(bench.length,force.filter(Boolean).length);
  return pairs(force.map(forced => forced ? [...bench,'pass'] : ['pass']))
    .filter(pair => switches(pair).length===needed && new Set(switches(pair)).size===needed)
    .map(pair => pair.join(', '));
}

function menu(request) {
  if (request.wait) return [];
  const mons = request.side.pokemon;
  const bench = mons.flatMap((m,i) => !m.active && !fainted(m) ? ['switch '+(i+1)] : []);
  if (request.forceSwitch) return replacements(request.forceSwitch,mons,bench).sort();
  if (request.active?.length !== 2) throw Error('Expected a doubles move request');
  const slots = request.active.map((state,i) => {
    if (!state || fainted(mons[i]) || mons[i].commanding) return ['pass'];
    const changes = [''];
    for (const [key,suffix] of [['canMegaEvo',' mega'],['canMegaEvoX',' megax'],['canMegaEvoY',' megay']]) {
      if (state[key]) changes.push(suffix);
    }
    const moves = state.moves.flatMap((move,j) => move.disabled ? [] :
      locations(move.target,i).flatMap(loc => changes.map(change =>
        'move '+(j+1)+(loc===null ? '' : ' '+loc)+change)));
    if (!state.trapped) moves.push(...bench);
    return moves;
  });
  return pairs(slots)
    .filter(pair => new Set(switches(pair)).size===switches(pair).length &&
                    pair.filter(cmd => / mega[xy]?$/.test(cmd)).length<=1)
    .map(pair => pair.join(', ')).sort();
}

module.exports = {menu};
