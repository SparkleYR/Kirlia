'use strict';

// Counterfactual snapshots only. These never issue commands to the phone or
// modify the simulator's research sessions. All hidden set inputs are assumptions.
const SIDES = ['own', 'opponent'];
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const PROTECT = new Set(['protect', 'detect', 'spikyshield', 'kingsshield', 'banefulbunker', 'silktrap', 'burningbulwark']);
const {singleProtectMenu} = require('./single-protect.cjs');
const PRACTICE_CONTEXT = 'verified-private-doubles';
const PRACTICE_REVIEWS = new Set(['survival', 'switch-entry', 'winpath', 'broader']);

function createPosition(owner, scenario, ledger, scenarioIndex=0, practice=false) {
  const dex = owner.sim.Dex.mod('champions');
  const teams = SIDES.map(side => {
    const rows = scenario[side];
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 2) throw new Error('Live snapshots require one or two active Pokemon per side');
    const bench = scenario.bench?.[side] || [];
    if (!Array.isArray(bench) || bench.length>2 || bench.length+rows.length>4) throw new Error('Too many confirmed battle members');
    const sets = rows.concat(bench).map(row => {
      const species = dex.species.get(row.species);
      if (!species.exists || species.isNonstandard) throw new Error('Unknown live species');
      const pool = dex.species.getMovePool(species.id);
      if (!Array.isArray(row.moves) || row.moves.length > 4 || row.moves.some(m => !pool.has(m))) throw new Error('Live moves fail Champions learnset validation');
      const evs = Object.fromEntries(STATS.map(stat => [stat, row.evs?.[stat] ?? 0]));
      if (Object.values(evs).some(n => !Number.isInteger(n) || n < 0 || n > 32) || Object.values(evs).reduce((a,b)=>a+b,0) > 66) throw new Error('Invalid Champions stat points');
      if (row.item && (!dex.items.get(row.item).exists || dex.items.get(row.item).isNonstandard)) throw new Error('Unavailable Champions held item');
      if (row.ability && !dex.abilities.get(row.ability).exists) throw new Error('Unknown ability');
      return {species:species.name, name:species.name, item:row.item || '', ability:row.ability || 'No Ability',
        nature:row.nature || 'Serious', evs, level:50, moves:row.moves.length ? row.moves : [pool.values().next().value]};
    });
    // Showdown requests retain a fainted Pokemon object in an empty doubles
    // slot. A neutral, immediately fainted placeholder preserves that invariant.
    if (rows.length===1) sets.splice(1,0,{...sets[0],name:'Vacant slot',ability:'No Ability',item:''});
    return sets;
  });
  const battle = new owner.sim.Battle({formatid:owner.format().id, seed:[1,2,3,4], send(){},
    p1:{name:'You',team:teams[0]}, p2:{name:'Opponent',team:teams[1]}});
  try {
    battle.choose('p1','default'); battle.choose('p2','default');
    battle.field.clearWeather(); battle.field.clearTerrain();
    for (let index = 0; index < 2; index++) {
      const side = battle.sides[index];
      side.sideConditions = {};
      side.pokemon.forEach((mon, slot) => {
        if (!mon) return;
        const row = slot<2 ? scenario[SIDES[index]][slot] : scenario.bench?.[SIDES[index]]?.[slot-2];
        const observed = row ? ledger.pokemon?.[SIDES[index]]?.[row.species] || {} : {};
        if (!row || observed.fainted || observed.confirmed_faint || observed.hp === 0) {
          // Hydrate an already-resolved faint without firing a second faint or
          // switch-in event. The slot remains present for Showdown's pass command.
          mon.hp=0; mon.fainted=true; mon.isActive=false; mon.ability='noability';
          side.pokemonLeft--;
          return;
        }
        if (scenario.allow_mega?.[SIDES[index]]===false) {
          mon.canMegaEvo=mon.canMegaEvoX=mon.canMegaEvoY=null;
        }
        if (observed.disguise_busted && mon.species.id==='mimikyu') {
          mon.formeChange('Mimikyu-Busted', null, true);
        }
        mon.boosts = {atk:0,def:0,spa:0,spd:0,spe:0,accuracy:0,evasion:0};
        for (const [stat, value] of Object.entries(observed.boosts || {})) {
          if (stat in mon.boosts && Number.isInteger(value)) mon.boosts[stat] = Math.max(-6,Math.min(6,value));
        }
        mon.volatiles = {};
        mon.status = ''; mon.statusState = {};
        if (observed.status) {
          if (!['slp','brn','par','psn','tox','frz'].includes(observed.status)) throw new Error('Invalid observed major status');
          // Restore history, rather than attempting to inflict a fresh status.
          // SetStatus rejects benched targets and may rerun prevention abilities.
          mon.status=observed.status;
          mon.statusState=battle.initEffectState({id:observed.status,target:mon,stage:0});
        }
        if (mon.status==='slp') {
          const proof=observed.rest_sleep, span=proof?.remaining;
          if (proof?.source==='confirmed Rest success' && Array.isArray(span) && span.length===2 &&
              span.every(t=>Number.isInteger(t)&&t>=1&&t<=3) && span[0]<=span[1]) {
            // Native Rest starts at 3 and the engine decrements before each
            // attempted move. Proven exact counters apply to every world.
            // Uncertain remaining ticks keep their endpoints across worlds;
            // for a single world choose the adverse end for each side.
            const endpoint=(scenarioIndex+index)%2;
            mon.statusState.startTime=3;
            mon.statusState.time=span[endpoint?0:1];
          } else mon.statusState.time=1+scenarioIndex;
        }
        if (observed.item_active === false) mon.clearItem();
        mon.hp = Math.max(1,Math.round(mon.maxhp * Math.max(0,Math.min(1,observed.hp ?? 1))));
        mon.activeTurns = observed.active_turns ?? 1;
        mon.activeMoveActions = observed.active_turns ?? 1;
        mon.newlySwitched = mon.activeTurns === 0;
        if (observed.last_move && dex.moves.get(observed.last_move).exists)
          mon.lastMove = dex.getActiveMove(observed.last_move);
        for (const move of mon.moveSlots) {
          const pp = row.move_pp?.[move.id];
          if (Number.isInteger(pp) && pp>=0 && pp<=move.maxpp) move.pp=pp;
        }
        if (observed.last_move && ['choiceband','choicespecs','choicescarf'].includes(mon.item)) {
          battle.setActiveMove(dex.getActiveMove(observed.last_move),mon,mon);
          mon.addVolatile('choicelock',mon);
          battle.clearActiveMove();
        }
        if (observed.protected_turn === ledger.turn-1 && (practice ? Number.isInteger(observed.protect_chain) && observed.protect_chain>0 : observed.protect_chain)) {
          mon.addVolatile('stall',mon);
          mon.volatiles.stall.counter=Math.min(729,3**observed.protect_chain);
          // The previous turn's residual tick already happened on the phone.
          if (practice) mon.volatiles.stall.duration=1;
        }
        for (let name of Object.keys(observed.volatiles || {})) {
          if (name==='itemlost' && slot<2 && !mon.item && mon.hasAbility('unburden')) mon.addVolatile('unburden',mon);
          if (name==='flashfire' && (owner.runtime?.live ?
              ['observed activation banner','observed fire power banner'].includes(observed.volatiles[name]?.source) :
              mon.hasAbility('flashfire'))) mon.addVolatile('flashfire',mon);
          if (name==='recharge') name='mustrecharge';
          if (name==='encore' && practice && hasWitnessedEncore(observed.volatiles[name])) continue;
          if (['taunt','encore','disable','substitute','confusion','leechseed','yawn','protect','mustrecharge'].includes(name)) {
            mon.addVolatile(name,mon);
            const seen=observed.volatiles[name];
            // A substitute's remaining HP is not displayed. Stress-test an
            // already active substitute as weakened in the second world.
            if (name==='substitute' && mon.volatiles.substitute &&
                scenarioIndex===1 && seen?.turn<ledger.turn-1) mon.volatiles.substitute.hp=1;
          }
        }
        // Initializing an already observed Substitute runs its creation hook;
        // its HP cost is already reflected in the captured health value.
        mon.hp = Math.max(1,Math.round(mon.maxhp * Math.max(0,Math.min(1,observed.hp ?? 1))));
      });
    }
    const source = battle.p1.active[0];
    const field = ledger.field || {};
    const stillActive=effect=>effect && effect.remaining?.[Math.min(1,scenarioIndex)]!==0;
    if (stillActive(field.weather) && field.weather.id) {
      const weather = practice && field.weather.id==='snow' ? 'snowscape' : field.weather.id;
      battle.field.setWeather(weather,source);
    }
    if (stillActive(field.terrain) && field.terrain.id) battle.field.setTerrain(field.terrain.id,source);
    if (stillActive(field.trickroom)) battle.field.addPseudoWeather('trickroom',source);
    for (const [key,effect] of Object.entries(field)) {
      if (key!=='weather' && key!=='terrain' && key!=='trickroom' && stillActive(effect) &&
          ['magicroom','wonderroom','gravity','watersport','mudsport','fairylock'].includes(key))
        battle.field.addPseudoWeather(key,source);
      const state = key==='weather' ? battle.field.weatherState : key==='terrain' ? battle.field.terrainState : battle.field.pseudoWeather[key];
      if (state && effect?.remaining) state.duration=Math.max(1,effect.remaining[Math.min(1,scenarioIndex)]);
    }
    for (let index=0;index<2;index++) {
      const pair=ledger.interactions?.[SIDES[index]];
      if (pair) {
        const side=battle.sides[index];
        const host=side.active.find(m=>!m.fainted && m.species.id===pair.host);
        const partner=side.active.find(m=>!m.fainted && m.species.id===pair.partner);
        if (host && partner) {
          // Restore an existing link. The onStart handler would apply +2 again.
          const effect=battle.dex.conditions.get('commanded');
          host.volatiles.commanded=battle.initEffectState({id:effect.id,target:host,source:partner,
            sourceSlot:partner.getSlot(),duration:0});
          partner.addVolatile('commanding',host);
        }
      }
      for (const [id, effect] of Object.entries(ledger.sides?.[SIDES[index]] || {})) {
        if (stillActive(effect) && ['tailwind','reflect','lightscreen','auroraveil','safeguard','mist',
             'wideguard','quickguard','craftyshield','matblock','luckychant','stealthrock','spikes','toxicspikes','stickyweb'].includes(id)) {
          const state=battle.sides[index];
          state.addSideCondition(id,source);
          if (effect.layers && state.sideConditions[id]) state.sideConditions[id].layers=effect.layers;
          if (effect.remaining && battle.sides[index].sideConditions[id]) battle.sides[index].sideConditions[id].duration=Math.max(1,effect.remaining[Math.min(1,scenarioIndex)]);
        }
      }
    }
    battle.turn = Math.max(1,ledger.turn || 1);
    if (owner.runtime?.live) restoreLiveEffects(battle, ledger, scenarioIndex);
    for (const mon of battle.getAllActive()) {
      for (const move of mon.moveSlots) { move.disabled=false; move.disabledSource=''; }
      battle.runEvent('DisableMove',mon);
      for (const move of mon.moveSlots) battle.singleEvent('DisableMove',dex.getActiveMove(move.id),null,mon);
    }
    battle.makeRequest('move');
    return battle;
  } catch(error) { battle.destroy(); throw error; }
}

function hasWitnessedEncore(lock) {
  if (!lock || !lock.move) return false;
  if (['native-own','spectator-lock'].includes(lock.source)) {
    const span = lock.remaining;
    return Array.isArray(span) && span.length===2 && span.every(x=>Number.isInteger(x) && x>=1 && x<=4) && span[0]<=span[1];
  }
  return lock.source==='observed text';
}

function restoreLiveEffects(battle, ledger, index) {
  for (const mon of battle.getAllActive()) {
    const seen = ledger.pokemon?.[SIDES[mon.side.n]]?.[mon.species.id]?.volatiles;
    const change = seen?.typechange, trap = seen?.partiallytrapped, lock = seen?.encore;
    if (hasWitnessedEncore(lock) && mon.hasMove(lock.move)) {
      const duration = ['native-own','spectator-lock'].includes(lock.source)
        ? lock.remaining[index%2]
        : Math.max(1, Math.min(3, 3 - Math.max(0, (ledger.turn || 1) - (lock.turn || ledger.turn || 1))));
      mon.volatiles.encore = battle.initEffectState({id:'encore',target:mon,move:lock.move,duration});
    }
    if (change?.consumed) {
      if (!['protean','libero'].includes(change.ability) || change.ability!==mon.ability ||
          !battle.dex.types.get(change.type).exists || !mon.setType(change.type)) throw Error('Incompatible type change');
      mon.abilityState[mon.ability] = true;
    }
    if (trap?.move==='firespin') {
      const source = battle.sides[SIDES.indexOf(trap.side)]?.active.find(m=>m?.species.id===trap.actor && !m.fainted);
      const duration = trap.remaining[index%trap.remaining.length];
      const divisor = trap.divisors[Math.floor(index/2)%trap.divisors.length];
      if (source && source!==mon && duration>0 && [6,8].includes(divisor)) {
        mon.volatiles.partiallytrapped = battle.initEffectState({id:'partiallytrapped',target:mon,
          source,sourceSlot:source.getSlot(),sourceEffect:battle.dex.moves.get(trap.move),duration,boundDivisor:divisor});
      }
    }
  }
  // Run native trapping after both sides have their actual types and sources.
  for (const mon of battle.getAllActive()) {
    mon.trapped = mon.maybeTrapped = false;
    battle.runEvent('TrapPokemon',mon);
    if (!mon.knownType || mon.runTrappingImmunity()) battle.runEvent('MaybeTrapPokemon',mon);
  }
}

function damage(owner, baseline, side, slot, targetSlot, id, roll) {
  const work = owner.clone(baseline);
  try {
    const source = work.sides[side].active[slot], target = work.sides[1-side].active[targetSlot];
    let move = work.dex.getActiveMove(id);
    work.setActiveMove(move,source,target);
    work.singleEvent('ModifyType',move,null,source,target,move,move);
    work.singleEvent('ModifyMove',move,null,source,target,move,move);
    move = work.runEvent('ModifyType',source,target,move,move);
    move = work.runEvent('ModifyMove',source,target,move,move);
    if (!move) return 0;
    if (move.category === 'Status') return null;
    if (owner.runtime?.live) {
      const targets = source.getMoveTargets(move,target).targets;
      if (!targets.includes(target)) return null;
      move.spreadHit = targets.length>1 && !move.smartTarget;
      if (source.hasAbility(['protean','libero'])) {
        work.singleEvent('PrepareHit',source.getAbility(),source.abilityState,source,target,move);
      }
    }
    const canHit = work.runEvent('TryHit',target,source,move);
    if (canHit === false || canHit === null) return {amount:0,percent:0,type:move.type,accuracy:move.accuracy,priority:move.priority || 0,category:move.category};
    move.willCrit = move.willCrit === true; // ordinary random criticals excluded
    if (!owner.runtime?.live) move.spreadHit = move.target==='allAdjacentFoes' ? work.sides[1-side].active.filter(mon=>mon && !mon.fainted).length>1 :
      move.target==='allAdjacent' && work.getAllActive().length>2;
    work.randomizer = base => Math.floor(base*(100-roll)/100);
    const amount = work.actions.getDamage(source,target,move,true);
    return {amount:Number(amount)||0, percent:(Number(amount)||0)/target.maxhp, type:move.type,
      accuracy:move.accuracy, priority:move.priority || 0, category:move.category};
  } finally { work.destroy(); }
}

// Score the remaining team's ability to cover live threats. A second copy
// of a role adds no bonus, and a KO removes the need to answer that foe.
function coverageValue(side,dex) {
  const alive=side.pokemon.filter(m=>!m.fainted && m.hp);
  const foes=side.foe.pokemon.filter(m=>!m.fainted && m.hp);
  if (!alive.length || !foes.length) return 0;
  const attacks=mon=>mon.moveSlots.map(s=>dex.moves.get(s.id)).filter(m=>m.category!=='Status');
  const immune=(m,type)=>!dex.getImmunity(type,m) || (type==='Ground' && m.ability==='levitate') ||
    (type==='Fire' && m.ability==='flashfire');
  const power=(mon,move,foe)=>immune(foe,move.type)?0:(move.basePower||50)*
    (mon.hasType(move.type)?1.5:1)*2**dex.getEffectiveness(move.type,foe);
  let result=0;
  const exposed=new Set();
  for (const foe of foes) {
    for (const move of attacks(foe)) {
      if (alive.some(m=>power(foe,move,m)>=150)) exposed.add(move.type);
    }
    if (alive.some(m=>attacks(m).some(move=>power(m,move,foe)>=200 &&
        (move.priority>0 || m.storedStats.spe>=foe.storedStats.spe)))) result+=.16;
  }
  for (const type of exposed) if (alive.some(m=>immune(m,type))) result+=.14;
  if (alive.some(m=>m.hasMove('tailwind') || m.hasMove('trickroom')) &&
      foes.some(f=>alive.some(m=>f.storedStats.spe>m.storedStats.spe))) result+=.12;
  if (alive.some(m=>m.ability==='intimidate') &&
      foes.some(f=>f.storedStats.atk>f.storedStats.spa)) result+=.08;
  return Math.min(.70,result);
}

function value(battle, knownFour={}) {
  // Only a fully accounted-for ranked four can establish a real terminal
  // loss. A hypothetical KO of both visible leads alone cannot establish this.
  if (battle.ended) {
    // A small survivor-HP tie break preserves productive attacks when every
    // sampled line loses, while any demonstrated win still dominates.
    const health=side=>side.pokemon.reduce((sum,mon)=>sum+(mon.fainted ? 0 : mon.hp/mon.maxhp),0);
    if (battle.winner===battle.p1.name && knownFour.opponent) return 12+.01*health(battle.p1);
    if (battle.winner===battle.p2.name && knownFour.own) return -12-.01*health(battle.p2);
  }
  const sideValue = side => {
    let score = side.pokemon.reduce((total, mon) => {
      if (mon.fainted) return total;
      const status = {slp:.32,frz:.4,par:.17,brn:mon.storedStats.atk > mon.storedStats.spa ? .23 : .1,tox:.15,psn:.1}[mon.status] || 0;
      const attacks = mon.moveSlots.map(slot=>battle.dex.moves.get(slot.id)).filter(move=>move.category!=='Status');
      const relevant = new Set(attacks.map(move=>move.overrideOffensiveStat || (move.category==='Physical' ? 'atk' : 'spa')));
      const offensive = [...relevant].reduce((score,stat)=>score+(mon.boosts[stat] || 0),0)/Math.max(1,relevant.size);
      const potential = .09*offensive + .04*(mon.boosts.def+mon.boosts.spd) + .05*mon.boosts.spe;
      const flashFire=mon.volatiles.flashfire && attacks.some(m=>m.type==='Fire') ? .16 : 0;
      return total + .9 + mon.hp/mon.maxhp - status + potential + flashFire +
        (mon.volatiles.substitute ? .12 : 0) - (mon.volatiles.taunt ? .07 : 0);
    },0);
    if (side.sideConditions.tailwind) {
      const remaining=side.sideConditions.tailwind.duration || 1;
      const threats=side.foe.active.filter(m=>m && !m.fainted && !m.volatiles.commanding);
      const crosses=side.active.filter(m=>m && !m.fainted && !m.volatiles.commanding).some(m=>
        threats.some(f=>m.getActionSpeed()>=f.getActionSpeed() && m.getActionSpeed()/2<f.getActionSpeed()));
      score += (crosses ? .11 : .045)*Math.min(3,remaining);
    }
    if (knownFour[SIDES[side.n]]) score+=coverageValue(side,battle.dex);
    if (side.sideConditions.reflect) score += .10;
    if (side.sideConditions.lightscreen) score += .10;
    if (side.sideConditions.auroraveil) score += .18;
    // Trick Room's future value depends on the actual assumed active speeds.
    if (battle.field.pseudoWeather.trickroom) {
      const averageSpeed = team => {
        const active = team.active.filter(mon => mon && !mon.fainted);
        return active.reduce((sum,mon)=>sum+mon.getStat('spe'),0)/Math.max(1,active.length);
      };
      const yours = averageSpeed(side), theirs = averageSpeed(side.foe);
      score += Math.max(-.25,Math.min(.25,(theirs-yours)/200));
    }
    return score;
  };
  // Defeating the reconstructed active pair does not prove the real match ended:
  // unseen/benched Pokemon are deliberately absent from this partial position.
  return sideValue(battle.p1)-sideValue(battle.p2);
}

function choiceDetails(battle, side, choice) {
  return choice.split(',').map((token,slot) => {
    const switching = /^switch (\d+)$/.exec(token.trim());
    if (switching) return {kind:'switch',slot,actor:battle.sides[side].active[slot].species.id,
      switch_to:battle.sides[side].pokemon[Number(switching[1])-1].species.id};
    const match = /^move (\d+)(?: (-?\d+))?(?: (mega[xy]?))?$/.exec(token.trim());
    if (!match) return null;
    const source = battle.sides[side].active[slot];
    const move = battle.dex.moves.get(source.moveSlots[Number(match[1])-1].id);
    const location = Number(match[2] || 0);
    const target = location > 0 ? battle.sides[1-side].active[location-1] : location < 0 ? battle.sides[side].active[-location-1] : null;
    return {slot,actor:source.species.id,move:move.id,target:target?.species.id || null,
      target_side:location<0 ? 'ally' : location>0 ? 'foe' : null,
      spread:['allAdjacent','allAdjacentFoes'].includes(move.target),priority:move.priority || 0,mega:match[3] || null};
  }).filter(Boolean);
}

function liveChoices(owner,battle,side,scenario,practice=false) {
  let legal=owner.legal(battle,side).filter(choice=>scenario.allow_mega?.[SIDES[side]] || !choice.includes('mega'));
  // Constrain our advice before screening, including fallback and follow-ups.
  // Legal opposing double guards remain possible.
  if (practice && side===0 && battle.p1.requestState==='move') {
    legal=singleProtectMenu(battle.p1.activeRequest,legal);
  }
  const occupied=legal.filter(choice=>choice.split(',').every(command=>{
    const match=/^move \d+ (-?\d+)/.exec(command.trim());
    if (!match) return true;
    const loc=Number(match[1]);
    const target=battle.sides[loc>0 ? 1-side : side].active[Math.abs(loc)-1];
    return target && !target.fainted && !target.volatiles.commanding;
  }));
  const candidates=occupied.length ? occupied : legal;
  const team=battle.sides[side];
  const productive=candidates.filter(choice=>choice.split(',').every((command,i)=>{
    const match=/^move (\d+)/.exec(command.trim());
    if (!match) return true;
    const id=team.activeRequest.active?.[i]?.moves[Number(match[1])-1]?.id;
    // Showdown accepts the input even though the game will fail the move.
    if (id==='tailwind' && team.sideConditions.tailwind) return false;
    if (['fakeout','firstimpression'].includes(id) && team.active[i]?.activeMoveActions>0) return false;
    return true;
  }));
  return productive.length ? productive : candidates;
}

function movePriority(battle,source,move,target) {
  const priority=battle.singleEvent('ModifyPriority',move,null,source,target,null,move.priority);
  return battle.runEvent('ModifyPriority',source,target,move,priority);
}

function incomingThreats(battle,side,action,table) {
  if (!action.move) return [];
  const mon=battle.sides[side].active[action.slot];
  // Priority hooks such as Prankster annotate this move. Dex entries are immutable.
  const move=battle.dex.getActiveMove(action.move);
  const target=battle.sides[action.target_side==='ally' ? side : 1-side].active.find(p=>p && p.species.id===action.target);
  const priority=movePriority(battle,mon,move,target);
  return table.filter(row=>row.side!==side && row.target===action.actor && row.available && row.max>=mon.hp/mon.maxhp)
    .filter(row=>row.priority>priority || (row.priority===priority && row.action_speed>=mon.getActionSpeed()));
}

// In a solved targeting situation, two rollouts with different RNG consumption
// can make a move into an immunity look safer than a real attack. Check actual
// execution too: Roost, redirection or a switch can make a zero chart entry hit.
function immuneSlots(battle,actions,table,scenario) {
  if (!scenario.known_four?.opponent || scenario.opponent.length!==1 || scenario.bench?.opponent?.length) return [];
  return actions.filter(a=>a.target_side==='foe' && !a.mega && table.some(row=>row.side===0 &&
    row.actor===a.actor && row.move===a.move && row.target===a.target && row.max===0) &&
    battle.dex.moves.get(a.move).basePower>0).map(a=>a.slot);
}

function reachedTarget(log,slot,move) {
  const user='p1'+String.fromCharCode(97+slot)+':';
  let active=false;
  for (const line of log) {
    if (line.startsWith('|move|')) active=line.startsWith('|move|'+user) && line.split('|')[3]===move;
    else if (active && /^\|-(damage|boost|unboost|status|start|enditem|sethp)\|p2/.test(line)) return true;
    else if (line==='|' || line.startsWith('|upkeep')) active=false;
  }
  return false;
}

function hasProductiveAlternative(plan,plans,worlds) {
  return plan.ineffective.some(slot=>plans.some(alternative=>{
    if (alternative.ineffective.length || plan.actions.length!==alternative.actions.length) return false;
    return plan.actions.every((action,index)=>{
      const other=alternative.actions[index];
      if (action.slot!==slot) return JSON.stringify(action)===JSON.stringify(other);
      if (other.actor!==action.actor || other.target!==action.target || other.target_side!==action.target_side) return false;
      return worlds.every(world=>world.damage.some(hit=>hit.side===0 && hit.actor===other.actor &&
        hit.target===other.target && hit.move===other.move && hit.available && hit.min>0 && hit.safe_alternative));
    });
  }));
}

function screen(battle, side, choices, table, limit) {
  const danger=new Map();
  const score = choice => choiceDetails(battle,side,choice).reduce((sum,action) => {
    if (action.kind==='switch') return sum+.38;
    const move = battle.dex.moves.get(action.move);
    const mon=battle.sides[side].active[action.slot];
    const key=action.slot+' '+action.move+' '+action.target_side+' '+action.target;
    if (!danger.has(key)) danger.set(key,incomingThreats(battle,side,action,table).length>0);
    if (danger.get(key)) sum-=.45;
    if (move.category === 'Status') {
      if (action.target_side==='ally' && (move.status || move.boosts && Object.values(move.boosts).some(n=>n<0))) {
        const ally = battle.sides[side].active.find(mon=>mon && mon.species.id===action.target);
        if (!(move.status && ally?.hasAbility(['guts','quickfeet','marvelscale','synchronize'])) &&
            !(move.boosts && ally?.hasAbility(['contrary','defiant','competitive']))) return sum-.9;
      }
      if (PROTECT.has(move.id)) return sum+.48;
      if (['tailwind','trickroom','spore','sleeppowder','willowisp','thunderwave','followme','ragepowder','wideguard'].includes(move.id)) return sum+.55;
      if (move.heal) return sum+1.5*Math.min(move.heal[0]/move.heal[1],1-mon.hp/mon.maxhp);
      if (move.boosts?.def>0 && mon.boosts.def<6 && mon.hasMove('bodypress')) return sum+.65;
      return sum+.30;
    }
    if (action.target_side==='ally') return sum-.7;
    const cells = table.filter(row=>row.side===side && row.actor===action.actor && row.move===action.move && (!action.target || row.target===action.target));
    if (!cells.length && !table.length) {
      // Continuation shortlist only; actual scores come from simulated turns.
      const targets=battle.sides[1-side].active.filter(mon=>mon && !mon.fainted && (!action.target || mon.species.id===action.target));
      return sum+targets.reduce((total,target)=>{
        if (!battle.dex.getImmunity(move.type,target)) return total;
        const physical=move.category==='Physical';
        const attack=mon.getStat(move.overrideOffensiveStat || (physical ? 'atk' : 'spa'),false,true);
        const stat=move.overrideDefensiveStat || (physical ? 'def' : 'spd');
        const stage=move.ignoreDefensive ? 0 : target.boosts[stat];
        const defense=(target.species.baseStats[stat]+20)*(stage>=0 ? (2+stage)/2 : 2/(2-stage));
        const power=(move.basePower || 50)*attack/defense*(mon.hasType(move.type) ? 1.5 : 1);
        return total+Math.min(1.4,power/130*2**battle.dex.getEffectiveness(move.type,target));
      },0);
    }
    return sum+cells.reduce((total,row)=>{
      const hp=row.target_hp;
      const range=(row.min+row.max)/2;
      return total+(Math.min(hp,range)+(row.min>=hp && !row.per_hit ? .46 : row.max>=hp ? .22 : 0))*
        (row.accuracy===true ? 1 : Number(row.accuracy || 100)/100);
    },0);
  },0);
  const ranked = choices.map(choice=>({choice,score:score(choice)})).sort((a,b)=>b.score-a.score);
  const selected = ranked.slice(0,Math.max(1,limit-4)).map(row=>row.choice);
  // Reserve switch coverage; it would otherwise lose to direct damage in screening.
  for (const row of ranked.filter(row=>row.choice.includes('switch')).slice(0,2)) {
    if (!selected.includes(row.choice)) selected.push(row.choice);
  }
  const supported=new Set();
  for (const row of ranked) {
    const tactics=choiceDetails(battle,side,row.choice).filter(a=>a.move && battle.dex.moves.get(a.move).category==='Status')
      .map(a=>a.slot+' '+a.move);
    if (tactics.some(t=>!supported.has(t))) {
      if (!selected.includes(row.choice) && selected.length<limit) selected.push(row.choice);
      tactics.forEach(t=>supported.add(t));
    }
    if (selected.length>=limit) break;
  }
  // Keep different first-slot moves in the finite shortlist, including support.
  const moves = new Set();
  for (const row of ranked) {
    if (selected.length>=limit) break;
    const signature = choiceDetails(battle,side,row.choice).map(a=>a.kind==='switch' ? 'switch'+a.switch_to : a.move+(a.mega || '')).join(',');
    if (!moves.has(signature) && !selected.includes(row.choice)) selected.push(row.choice);
    moves.add(signature);
    if (selected.length>=limit) break;
  }
  return selected;
}

// Use only evidence available on the player's side. Omitting an ambiguous reveal
// conservatively shares a follow-up across more worlds.
function followupView(battle, legal, logStart) {
  const reveals = [];
  for (const line of battle.log.slice(logStart)) {
    if (/^\|(?:move|switch|drag|-item|-enditem|-ability|-activate|-mega)\|/.test(line)) {
      // A switch line may have side-private HP variants. Keep identity only.
      const fields = line.split('|');
      reveals.push(fields.slice(1, fields[1] === 'move' ? 5 : 4));
    }
  }
  const slots = battle.sides.map(side => side.active.map(mon => mon && [
    (mon.illusion || mon).species.id, side === battle.p1 ? mon.hp : mon.getHealth().shared, mon.status, mon.boosts
  ]));
  return JSON.stringify([battle.p1.requestState, legal, slots, reveals, battle.field.weather,
    battle.field.terrain, Object.keys(battle.field.pseudoWeather).sort(),
    battle.sides.map(side => Object.keys(side.sideConditions).sort())]);
}

// A forced switch can leave total team HP unchanged. Price the incoming pair's
// ability to threaten the board after entry hooks have resolved.
function entryPressure(battle, side) {
  let pressure=0;
  for (const mon of side.active.filter(p=>p && !p.fainted)) {
    const attacks=mon.moveSlots.filter(slot=>slot.pp && !slot.disabled).map(slot=>battle.dex.moves.get(slot.id))
      .filter(move=>move.category!=='Status' && move.basePower);
    const foes=side.foe.active.filter(p=>p && !p.fainted);
    for (const foe of foes) {
      const threat=attacks.reduce((best,move)=>{
        if (!battle.dex.getImmunity(move.type,foe)) return best;
        const stab=mon.hasType(move.type) ? 1.5 : 1;
        return Math.max(best,stab*move.basePower/100*2**battle.dex.getEffectiveness(move.type,foe));
      },0);
      pressure+=Math.min(2,threat)/foes.length;
    }
  }
  return pressure;
}

function endgameValue(owner,battle,scenario,stats,practice) {
  const known=scenario.known_four;
  if (battle.ended || !known?.own || !known.opponent || !battle.sides.some(side=>side.pokemonLeft===1) ||
      battle.sides.some(side=>side.pokemon.some(mon=>!mon.fainted && !mon.isActive))) return value(battle,known);
  // Give healing, setup and a Protect turn a chance to convert into actual
  // progress. Each side's fixed continuation policy sees its own legal moves
  // and the public board. It cannot select based on the other side's set.
  let position=battle;
  try {
    for (let depth=0;depth<2 && !position.ended;depth++) {
      if (position.sides.some(side=>side.requestState!=='move')) break;
      const commands=position.sides.map((_,side)=>screen(position,side,liveChoices(owner,position,side,scenario,practice),[],1)[0]);
      const next=owner.advanceBattle(position,commands);
      if (position!==battle) position.destroy();
      position=next;
      stats.endgame_nodes++;
    }
    return value(position,known);
  } finally { if (position!==battle) position.destroy(); }
}

function continuation(owner, battle, scenario, stats, start, logStart, practice) {
  const baseline = value(battle,scenario.known_four) - start;
  if (battle.ended) return {view:'terminal', values:new Map([['wait',baseline]])};
  const legal = battle.sides.map((side,i) => side.requestState
    ? liveChoices(owner,battle,i,scenario,practice)
    : [null]);
  const choices = legal.map((rows,i) => {
    if (battle.sides[i].requestState !== 'move') return rows;
    const shortlist = screen(battle,i,rows,[],4);
    // Keep a shared legal fallback even if hidden sets change move ordering.
    if (i===0) {
      const fallback=rows.reduce((best,cmd)=>ownChoiceKey(battle,cmd)<ownChoiceKey(battle,best) ? cmd : best);
      if (!shortlist.includes(fallback)) shortlist.splice(3,1,fallback);
    }
    return shortlist;
  });
  const replacing=battle.sides.some(side => side.requestState === 'switch');
  if (replacing) stats.replacement_positions++;
  stats.second_turn_positions++;
  const values = new Map();
  for (const row of choices[0]) {
    let total=0, worst=Infinity;
    for (const column of choices[1]) {
      battle.prng=new owner.sim.PRNG([211,37,11,83]);
      const work=owner.advanceBattle(battle,[row,column]);
      try {
        const positioning=replacing ? .12*(entryPressure(work,work.p1)-entryPressure(work,work.p2)) : 0;
        const score=endgameValue(owner,work,scenario,stats,practice)-start+positioning;
        total+=score;
        worst=Math.min(worst,score);
        stats.continuation_nodes++;
      } finally { work.destroy(); }
    }
    values.set(row===null ? null : ownChoiceKey(battle,row),.65*total/choices[1].length+.35*worst);
  }
  return {view:followupView(battle,legal[0].map(cmd=>cmd===null ? null : ownChoiceKey(battle,cmd)).sort(),logStart), values};
}

// Choose one common follow-up per observable position, even if different private
// sets would favor different actions. Each sample has equal mass here.
function sharedFollowups(branches) {
  const groups = new Map();
  for (const branch of branches) {
    if (!groups.has(branch.view)) groups.set(branch.view,[]);
    groups.get(branch.view).push(branch.values);
  }
  const gains = [];
  for (const worlds of groups.values()) {
    let best=-Infinity, selected;
    for (const action of worlds[0].keys()) {
      if (!worlds.every(world => world.has(action))) continue;
      const results=worlds.map(world => world.get(action));
      const score=.65*results.reduce((a,b)=>a+b,0)/results.length+.35*Math.min(...results);
      if (score>best) {best=score;selected=results;}
    }
    if (!selected) throw new Error('No shared legal continuation for a single player view');
    gains.push(...selected);
  }
  return gains;
}

function ownChoiceKey(battle, choice) {
  return choice.split(',').map((part,i) => {
    const command=part.trim(), tokens=command.split(' ');
    const mon=battle.p1.active[i];
    if (tokens[0]==='move') tokens[1]=mon.moveSlots[Number(tokens[1])-1].id;
    if (tokens[0]==='switch') tokens[1]=battle.p1.pokemon[Number(tokens[1])-1].species.id;
    return (mon?.species.id || '')+' '+tokens.join(' ');
  }).join(',');
}

function sharedRootChoices(screens) {
  const ranks=new Map();
  for (const screen of screens) {
    screen.proposed.forEach((key,i)=>ranks.set(key,(ranks.get(key)||0)+12-i));
  }
  // Keep a jointly legal fallback even when every shortlist favors a different set.
  for (const key of screens[0].commands.keys()) if (!ranks.has(key)) ranks.set(key,0);
  return [...ranks.keys()].filter(key=>screens.every(screen=>screen.commands.has(key)))
    .sort((a,b)=>ranks.get(b)-ranks.get(a)).slice(0,12);
}

// Pair speed control with the partner's most likely attack into each
// slot. Damage-only screening can fill every column with spread attacks.
function windReplies(battle,scenario,legal) {
  if (!scenario.opponent.some(mon=>mon.moves.includes('tailwind'))) return [];
  const targets=new Map();
  for (const choice of legal) {
    const actions=choiceDetails(battle,1,choice);
    if (!actions.some(a=>a.move==='tailwind')) continue;
    const hit=actions.find(a=>a.target_side==='foe' && battle.dex.moves.get(a.move).category!=='Status');
    if (!hit) continue;
    const weight=scenario.opponent[hit.slot].move_weights?.[hit.move] || 0;
    if (!targets.has(hit.target) || weight>targets.get(hit.target).weight) targets.set(hit.target,{choice,weight});
  }
  return [...targets.values()].map(r=>r.choice);
}

// Include threats that a generic damage shortlist misses, especially a
// protected target buying its partner a knockout on the other side.
function damageCells(side,action,table) {
  if (action.target_side==='ally' || !action.move) return [];
  return table.filter(d=>d.side===side && d.actor===action.actor && d.move===action.move &&
    d.available && (!action.target || d.target===action.target));
}

// Shortlist heuristic only. Combine landed damage before crediting a target's
// remaining HP and a KO. For up to two attacks enumerate hit/miss alternatives;
// this preserves the benefit of a second attack covering a miss. The existing
// interval-crossing weight is a ranking heuristic, not a measured KO rate.
function jointImpact(actions) {
  const targets=new Map();
  let score=0;
  for (const cells of actions) for (const cell of cells) {
    if (!targets.has(cell.target)) targets.set(cell.target,[]);
    targets.get(cell.target).push(cell);
    if (!cell.safe_alternative) score-=.035;
  }
  for (const cells of targets.values()) {
    const hp=cells[0].target_hp;
    function credit(i,low,high,mass) {
      if (!mass) return 0;
      if (i===cells.length) return mass*(Math.min(hp,(low+high)/2)+(low>=hp?1:high>=hp?.45:0));
      const d=cells[i], hit=typeof d.accuracy==='number'?d.accuracy/100:1;
      return credit(i+1,low+d.min,high+d.max,mass*hit)+credit(i+1,low,high,mass*(1-hit));
    }
    score+=credit(0,0,0,1);
  }
  return score;
}

function impact(battle,side,action,table) {
  return jointImpact([damageCells(side,action,table)]);
}

function canFake(source, target) {
  return Boolean(source && !source.fainted && !source.volatiles?.commanding &&
    target && !target.fainted && !target.volatiles?.commanding &&
    source.activeMoveActions === 0 &&
    (!target.hasType('Ghost') || source.hasAbility(['scrappy','mindseye']) || target.volatiles?.foresight));
}

function tacticalPairs(battle,side,legal,table) {
  const pairs=new Map(), cache=new Map();
  const cells=a=>{
    const key=[a.slot,a.move,a.target_side,a.target].join(':');
    if (!cache.has(key)) cache.set(key,damageCells(side,a,table));
    return cache.get(key);
  };
  for (const cmd of legal) {
    const actions=choiceDetails(battle,side,cmd);
    if (actions.length!==2 || actions.some(a=>a.target_side==='ally')) continue;
    const guard=actions.find(a=>PROTECT.has(a.move));
    const fake=actions.find(a=>a.move==='fakeout');
    const wind=actions.find(a=>a.move==='tailwind');
    const pivot=actions.find(a=>a.kind==='switch');
    const hit=actions.find(a=>a.move && a!==fake && battle.dex.moves.get(a.move).category!=='Status');
    const fakeValid=fake && canFake(battle.sides[side].active[fake.slot],
      battle.sides[1-side].active.find(m=>m && m.species.id===fake.target));
    let group;
    if (guard && hit && !battle.sides[side].active[guard.slot].volatiles.stall) {
      const coverage=side && table.some(d=>d.side===side && d.actor===hit.actor &&
        d.move===hit.move && d.target===hit.target && d.min>=d.target_hp && d.safe_alternative);
      group='guard '+guard.slot+' '+(hit.target || 'spread')+(coverage?' safe KO':'');
    } else if (!side && wind && fakeValid) group='wind fake '+fake.target;
    else if (!side && wind && pivot) group='wind switch '+pivot.switch_to;
    else if (!side && wind && guard) group='wind guard';
    else if (!side && fakeValid && hit) group='fake hit '+fake.target;
    else if (!side && hit && actions.some(a=>a.move==='haze')) group='haze '+(hit.target||'spread');
    else if (!side && pivot && hit) group='pivot '+pivot.slot+' '+pivot.switch_to+' '+(hit.target||'spread');
    else if (!side && actions.every(a=>a.target_side==='foe') && actions[0].target===actions[1].target &&
             actions.every(a=>battle.dex.moves.get(a.move).category!=='Status')) group='focus '+actions[0].target;
    else if (!side && actions.every(a=>a.target_side==='foe') && actions[0].target!==actions[1].target &&
             actions.every(a=>battle.dex.moves.get(a.move).category!=='Status')) group='split '+actions[0].target;
    else continue;
    const score=jointImpact(actions.map(cells)) + .05*actions.filter(a=>a.mega).length;
    if (!pairs.has(group) || pairs.get(group).score<score) pairs.set(group,{cmd,score});
  }
  return [...pairs.values()].sort((a,b)=>b.score-a.score).map(p=>p.cmd);
}

function replyWeight(battle,scenario,action,table) {
  if (action.kind==='switch') return .15;
  let weight=scenario.opponent[action.slot].move_weights?.[action.move] ?? 1;
  if (PROTECT.has(action.move)) {
    const mon=battle.p2.active[action.slot];
    if (table.some(d=>!d.side && d.available && d.target===action.actor && d.max>=mon.hp/mon.maxhp)) weight*=3;
  } else weight*=.65+impact(battle,1,action,table);
  return weight;
}

// Per-target Encore replies (for each active ally with a known valid last move)
// and per-target Fake Out candidates (Ghost-aware via canFake), paired with
// partner damage, plus opposing Wide Guard paired with partner damage.
function supportCoverage(battle, side, legal, table) {
  const ownSide=battle.sides[side], foeSide=battle.sides[1-side];
  const best=new Map();
  const isHit=a=>a.move && a.move!=='fakeout' && a.target_side!=='ally' &&
    battle.dex.moves.get(a.move).category!=='Status';
  for (const cmd of legal) {
    const actions=choiceDetails(battle,side,cmd);
    if (actions.some(a=>a.target_side==='ally' && battle.dex.moves.get(a.move).category!=='Status')) continue;
    const score=actions.reduce((sum,a)=>sum+(a.move ? impact(battle,side,a,table) : 0),0);
    const hasHit=a=>actions.some(other=>other!==a && isHit(other));
    for (const a of actions) {
      if (side===1 && a.move==='encore' && a.target_side==='foe' && a.target) {
        const target=foeSide.active.find(m=>m && !m.fainted && !m.volatiles?.commanding && m.species.id===a.target);
        if (target?.lastMove && target.hasMove(target.lastMove.id)) {
          const key=`encore:${a.target}:${hasHit(a) ? 'hit' : 'any'}`;
          if (!best.has(key) || best.get(key).score<score) best.set(key,{cmd,score});
        }
      }
      if (side===0 && a.move==='fakeout' && a.target_side==='foe' && a.target) {
        const source=ownSide.active[a.slot];
        const target=foeSide.active.find(m=>m && !m.fainted && !m.volatiles?.commanding && m.species.id===a.target);
        if (canFake(source,target) && hasHit(a)) {
          const key=`fake:${a.target}`;
          if (!best.has(key) || best.get(key).score<score) best.set(key,{cmd,score});
        }
      }
      if (side===1 && a.move==='wideguard' && hasHit(a)) {
        const key='wide:hit';
        if (!best.has(key) || best.get(key).score<score) best.set(key,{cmd,score});
      }
    }
  }
  const out=[], covered=new Set();
  for (const [key,entry] of [...best.entries()].sort((a,b)=>b[1].score-a[1].score)) {
    if (key.startsWith('encore:')) {
      const target=key.split(':')[1];
      if (key.endsWith(':any') && best.has(`encore:${target}:hit`)) continue;
      if (covered.has(target)) continue;
      covered.add(target);
    }
    out.push(entry.cmd);
  }
  return out;
}

// Reserve one valid joint reply per observed team tactic and available Mega.
// A damage-only ranking can miss Trick Room or Snow Warning + Aurora Veil.
function compositionReplies(battle, legal, table) {
  const tactics = new Set(['trickroom','tailwind','auroraveil','reflect','lightscreen','followme','ragepowder',
    'wideguard','quickguard','encore','fakeout','firstimpression']);
  const guards = new Set(['quickguard','wideguard']);
  const entry = new Set(['fakeout','firstimpression']);
  const best = new Map();
  for (const cmd of legal) {
    const actions = choiceDetails(battle,1,cmd);
    if (!actions.some(a=>a.mega || tactics.has(a.move))) continue;
    if (actions.some(a=>a.target_side==='ally' && battle.dex.moves.get(a.move).category!=='Status')) continue;
    const score = actions.reduce((sum,a)=>sum+(a.mega ? .1 : 0)+
      (tactics.has(a.move) ? .3 : 0)+(a.move ? impact(battle,1,a,table) : 0),0);
    const guard = actions.find(a=>guards.has(a.move));
    const attack = actions.find(a=>entry.has(a.move));
    const keys = [];
    if (guard && attack) keys.push(guard.slot+guard.move+attack.move+':'+attack.target);
    for (const a of actions) {
      if (a.mega) keys.push('mega'+a.slot);
      if (tactics.has(a.move)) keys.push(a.slot+a.move);
    }
    for (const key of keys) if (!best.has(key) || best.get(key).score<score) best.set(key,{cmd,score});
  }
  return new Set([...best.values()].map(row=>row.cmd));
}

// An observed move preference is not a separate prior for each legal target.
// Split a joint intent's evidence among its screened target/bench alternatives.
// Keep the strongest contextual support for the intent, so adding a weak or
// equivalent alternative cannot multiply that support.
function replyWeights(responses, actionWeight) {
  const intents=new Map(), weights=new Map();
  for (const response of responses) {
    const key=JSON.stringify(response.actions.map(a=>[a.slot,a.move||a.kind,a.mega||null]));
    const raw=response.actions.reduce((total,a)=>total*actionWeight(a),1);
    if (!intents.has(key)) intents.set(key,[]);
    intents.get(key).push([response.choice,raw]);
  }
  for (const rows of intents.values()) {
    const total=rows.reduce((sum,r)=>sum+r[1],0), peak=Math.max(...rows.map(r=>r[1]));
    for (const [choice,raw] of rows) weights.set(choice,total ? peak*raw/total : 0);
  }
  return weights;
}

function guardAlternatives(battle,commands,table) {
  const guards=new Map();
  for (const [key,command] of commands) {
    for (const action of choiceDetails(battle,0,command)) {
      if (!PROTECT.has(action.move)) continue;
      const source=battle.p1.active[action.slot];
      if (source.volatiles.stall) continue;
      const hit=table.find(d=>d.side===1 && d.target===action.actor && d.available &&
        d.min>=source.hp/source.maxhp && (d.priority>0 || d.priority===0 && d.action_speed>source.getActionSpeed()) &&
        !battle.dex.moves.get(d.move).breaksProtect);
      if (!hit) continue;
      const parts=key.split(',');
      parts[action.slot]='*';
      guards.set(parts.join(','),{key,hit});
    }
  }
  return guards;
}

function analyzeLive(owner,{scenarios,ledger={},joint=true,depth=2,audit_moves=null,
                            review='standard',budget_ms=8000,practice_context}, publishFallback, watchdogEnd=Infinity) {
  // Only the capture service may attach the private-preview attestation.
  // Never infer it from the runtime, a requested review or a sampled world.
  // Keep it request-local: this worker is reused between different matches.
  const practice=owner.runtime?.live===true && practice_context===PRACTICE_CONTEXT;
  const deadline=practice ? Math.min(watchdogEnd,performance.now()+Math.min(10000,Math.max(100,budget_ms)))-100 : null;
  if (!Array.isArray(scenarios) || scenarios.length<1 || scenarios.length>5) throw new Error('Require one to five live set scenarios');
  if (![1,2].includes(depth)) throw new Error('Live search depth must be one or two turns');
  const all = [], screens = [], combined = new Map();
  const manual = joint && scenarios.every(s=>s.use_actor===true) ? require('./manual-policy.cjs') : null;
  let policy;
  const priors = new Map();
  const preservation = new Map();
  if (manual) {
    const info = manual.status(owner);
    policy = info.ready ? {kind:'move',active:true,id:info.actor_sha256} :
      {kind:'move',active:false,reason:info.reason};
  }
  const repeatGuard=scenarios.some(s=>SIDES.some(side=>s[side].length===1 &&
    s[side].some(mon=>{
      const seen=ledger.pokemon?.[side]?.[mon.species];
      return seen?.protect_chain && seen.protected_turn===ledger.turn-1 && mon.moves.some(move=>PROTECT.has(move));
    })));
  // In a lone survivor's repeated Protect line, one lucky first-turn sample
  // must not determine the whole second-turn evaluation. Use common seeds for
  // attacking alternatives too, so their outcomes are directly comparable.
  const firstSamples=repeatGuard ? 6 : 2;
  const refinementSamples=repeatGuard ? firstSamples : 1;
  const seed=(scenario,sample)=>sample<2 ? [71,scenario+1,sample+1,321] :
    [9317*sample,scenario+31,7919*sample,3571*sample];
  const search={requested_turns:depth,refined_candidates:0,second_turn_positions:0,replacement_positions:0,continuation_nodes:0,endgame_nodes:0};
  search.root_samples=firstSamples;
  search.refinement_samples=refinementSamples;
  for (let scenarioIndex=0;scenarioIndex<scenarios.length;scenarioIndex++) {
    const scenario = scenarios[scenarioIndex];
    const battle = createPosition(owner,scenario,ledger,scenarioIndex,practice);
    try {
      const table = [], speeds = [];
      for (let side=0;side<2;side++) {
        battle.sides[side].active.forEach((source,slot)=>{
          if (!source || source.fainted || source.volatiles.commanding || !scenario[SIDES[side]][slot]) return;
          speeds.push({side,actor:source.species.id,speed:source.getStat('spe'),action_speed:source.getActionSpeed()});
          if (owner.runtime?.live && source.canMegaEvo && scenario.allow_mega?.[SIDES[side]]) {
            const copy = owner.clone(battle);
            try {
              const projected = copy.sides[side].active[slot];
              if (copy.actions.runMegaEvo(projected)) speeds.push({side,actor:source.species.id,
                conditional_mega:projected.species.name,ability:projected.ability,
                speed:projected.getStat('spe'),action_speed:projected.getActionSpeed()});
            } finally { copy.destroy(); }
          }
          for (const id of scenario[SIDES[side]][slot].moves) {
            const move=battle.dex.moves.get(id);
            if (move.category==='Status' || (['fakeout','firstimpression'].includes(id) && source.activeMoveActions>0)) continue;
            battle.sides[1-side].active.forEach((target,targetSlot)=>{
              if (!target || target.fainted || target.volatiles.commanding) return;
              const low=damage(owner,battle,side,slot,targetSlot,id,15),high=damage(owner,battle,side,slot,targetSlot,id,0);
              if (low && high) table.push({side,actor:source.species.id,move:id,target:target.species.id,
                target_hp:target.hp/target.maxhp,
                costly:Boolean(move.recoil || move.hasCrashDamage || move.selfdestruct ||
                  Object.values(move.self?.boosts || {}).some(n=>n<0)),
                min:low.percent,max:high.percent,type:high.type,accuracy:high.accuracy,
                safe_alternative:!move.recoil && !move.selfdestruct && !move.self && !move.hasCrashDamage &&
                  !(move.flags.contact && (target.hasAbility(['ironbarbs','roughskin']) || target.hasItem('rockyhelmet'))),
                priority:movePriority(battle,source,move,target),action_speed:source.getActionSpeed(),
                available:Boolean(battle.sides[side].activeRequest?.active?.[slot]?.moves.some(move=>move.id===id && !move.disabled && move.pp>0)),
                per_hit:Boolean(battle.dex.moves.get(id).multihit)});
            });
          }
        });
      }
      const legal = [0,1].map(side=>liveChoices(owner,battle,side,scenario,joint && practice));
      const rows = screen(battle,0,legal[0],table,12), columns = screen(battle,1,legal[1],table,8);
      const guardBypasses = [];
      if (owner.runtime?.live && joint) {
        for (const cmd of compositionReplies(battle,legal[1],table)) {
          if (!columns.includes(cmd)) columns.push(cmd);
        }
        for (const cmd of supportCoverage(battle,1,legal[1],table)) {
          if (!columns.includes(cmd)) columns.push(cmd);
        }
        const foeMoves = new Set(columns.flatMap(cmd=>choiceDetails(battle,1,cmd).map(a=>a.move)));
        for (const [guard,blocked] of [
          ['quickguard', a=>a.priority>0 && a.target_side==='foe'],
          ['wideguard', a=>a.spread],
        ]) {
          if (!foeMoves.has(guard)) continue;
          const bypass = legal[0].filter(cmd=>!choiceDetails(battle,0,cmd).some(blocked));
          const [candidate] = screen(battle,0,bypass,table,1);
          if (candidate) guardBypasses.push(ownChoiceKey(battle,candidate));
        }
      }
      if (manual) for (const reply of [...windReplies(battle,scenario,legal[1]),...tacticalPairs(battle,1,legal[1],table)]) {
        if (!columns.includes(reply)) columns.push(reply);
      }
      const responses = columns.map(choice=>({choice,actions:choiceDetails(battle,1,choice)}));
      const commands=new Map(legal[0].map(cmd=>[ownChoiceKey(battle,cmd),cmd]));
      const guards=manual ? guardAlternatives(battle,commands,table) : new Map();
      const tactics=manual ? [...new Set([
        ...tacticalPairs(battle,0,legal[0],table),
        ...(practice ? supportCoverage(battle,0,legal[0],table) : []),
      ])].map(cmd=>ownChoiceKey(battle,cmd)) : [];
      const details=new Map(legal[0].map(cmd=>[ownChoiceKey(battle,cmd),choiceDetails(battle,0,cmd)]));
      screens.push({commands,proposed:rows.map(cmd=>ownChoiceKey(battle,cmd)),columns,guards,tactics,details,guardBypasses});
      all.push({index:scenarioIndex,damage:table,speeds,responses,legal_joint:legal.map(rows=>rows.length),screened_joint:[0,columns.length]});
    } finally { battle.destroy(); }
  }
  let common=sharedRootChoices(screens);
  if (publishFallback && joint && common.length) {
    // Publish a complete, common legal choice before running the actor or
    // rollouts. Do not attach a fabricated search score to this shortlist.
    const key = common[0], first = screens[0];
    publishFallback({backend:'Pokemon Showdown Champions', scenarios:all,
      recommendations:[{choice:first.commands.get(key),actions:first.details.get(key),score:0}],
      policy:{kind:'move',active:false,reason:'Search deadline reached'},
      search:{requested_turns:0,fallback:true}, limitations:['Legal shortlist only. Rollouts did not finish.']});
  }
  if (policy?.active) {
    for (const [scenarioIndex,screen] of screens.entries()) {
      const battle=createPosition(owner,scenarios[scenarioIndex],ledger,scenarioIndex,practice);
      const legal=[Array.from(screen.commands.values())], table=all[scenarioIndex].damage;
      try {
        for (const [cmd,plan] of manual.preserveOptions(battle,ledger,legal[0],table,choiceDetails)){
          const key=ownChoiceKey(battle,cmd);
          const total=preservation.get(key)||{...plan,order:0,bonus:0,cover:0};
          total.cover+=plan.cover/scenarios.length;
          total.order+=plan.order/scenarios.length;
          total.bonus+=plan.bonus/scenarios.length;
          preservation.set(key,total);
        }
        for (const [cmd,weight] of manual.actionWeights(owner,battle,legal[0],ledger)) {
          const key=ownChoiceKey(battle,cmd);
          priors.set(key,(priors.get(key)||0)+weight/scenarios.length);
        }
      } catch (error) {
        policy={kind:'move',active:false,reason:error.message};
        break;
      } finally { battle.destroy(); }
    }
  }
  if (policy?.active) {
    const ranked=[...priors.keys()].filter(k=>screens.every(s=>s.commands.has(k)))
      .sort((a,b)=>priors.get(b)-priors.get(a));
    if (ranked.length) {
      // Leave space for at least four independent search proposals.
      const switches=common.filter(k=>screens[0].commands.get(k).includes('switch')).slice(0,2);
      const saves=[...preservation.keys()].filter(k=>screens.every(s=>s.commands.has(k)))
        .sort((a,b)=>preservation.get(b).order-preservation.get(a).order).slice(0,4);
      common=[...new Set([...ranked.slice(0,saves.length?6:8),...saves,...switches,...common,...ranked])].slice(0,12);
      search.preservation_candidates=saves.length;
      policy.candidates=ranked.length;
      policy.peak=priors.get(ranked[0]);
    } else policy={kind:'move',active:false,reason:'No shared legal actor choice'};
  }
  for (const key of new Set(screens.flatMap(screen=>screen.guardBypasses))) {
    if (!common.includes(key) && screens.every(screen=>screen.commands.has(key))) common.push(key);
  }
  const guarded=new Map();
  if (manual) {
    // A low actor weight cannot exclude a legal guard for a threatened
    // partner. Hold the other slot's move or switch fixed for comparison.
    for (const key of common) {
      const parts=key.split(',');
      for (let slot=0;slot<parts.length;slot++) {
        if (!parts[slot].includes(' move ')) continue;
        const pair=parts.slice();
        pair[slot]='*';
        for (const screen of screens) {
          const guard=screen.guards.get(pair.join(','));
          if (!guard || !screens.every(s=>s.commands.has(guard.key))) continue;
          if (!guarded.has(guard.key)) guarded.set(guard.key,guard.hit);
        }
      }
    }
    const sharedTactics=screens[0].tactics.filter(k=>screens.every(s=>s.commands.has(k)));
    const windTactics=sharedTactics.filter(k=>k.includes(' move tailwind'));
    const tactics=[...windTactics,...sharedTactics.filter(k=>!k.includes(' move tailwind')).slice(0,10)];
    common=[...new Set([...common,...[...guarded.keys()].slice(0,4),...tactics])];
    search.tactics={roots:common,guard_replies:all.map(world=>world.responses
      .filter(r=>r.actions.some(a=>PROTECT.has(a.move)))
      .map(r=>r.actions.map(a=>[a.actor,a.move||'switch',a.target||a.switch_to].filter(Boolean).join(' ')).join(', ')))};
  }
  if (audit_moves) {
    if (!Array.isArray(audit_moves) || audit_moves.length>8)
      throw Error('Audit expects a list of up to eight move IDs or switch');
    common=[...screens[0].commands.keys()].filter(key=>screens.every(s=>s.commands.has(key)) &&
      screens[0].details.get(key).every(a=>audit_moves.includes(a.move||a.kind)));
    if (common.length>100) throw Error('Narrow the list of moves for exhaustive root scoring');
  }
  const extended=policy?.active && depth===2 && search.preservation_candidates>0 &&
    scenarios.every(s=>s.known_four?.own && s.bench?.opponent?.length);
  if(extended)search.policy_rollouts={finished:0,abstained:0};
  for (const [scenarioIndex,screen] of screens.entries()) {
    const scenario=scenarios[scenarioIndex];
    all[scenarioIndex].screened_joint[0]=common.length;
    if (!joint || !scenarios.every(s=>s.own.every(mon=>mon.moves.length))) continue;
    const battle=createPosition(owner,scenario,ledger,scenarioIndex,practice);
    try {
      const weights=replyWeights(all[scenarioIndex].responses,action=>
        manual ? replyWeight(battle,scenario,action,all[scenarioIndex].damage) :
        action.kind==='switch' ? .15 : scenario.opponent[action.slot].move_weights?.[action.move] ?? 1);
      for (const response of all[scenarioIndex].responses) response.relative_weight=weights.get(response.choice);
      const start = value(battle,scenario.known_four);
      for (const key of common) {
        const row=screen.commands.get(key);
        const actions=choiceDetails(battle,0,row);
        const ineffective=new Set(immuneSlots(battle,actions,all[scenarioIndex].damage,scenario));
        let total=0,worst=Infinity,n=0,abilityCost=0,policyCost=0;
        const outcomes=[];
        for (const column of screen.columns) {
          let columnTotal=0;
          for (let sample=0;sample<firstSamples;sample++) {
            battle.prng = new owner.sim.PRNG(seed(scenarioIndex,sample));
            const work = owner.advanceBattle(battle,[row,column]);
            try {
              for (const slot of ineffective) {
                const action=actions.find(a=>a.slot===slot);
                if (reachedTarget(work.log.slice(battle.log.length),slot,battle.dex.moves.get(action.move).name)) ineffective.delete(slot);
              }
              const gained=work.p2.pokemon.filter(m=>!m.fainted).reduce((penalty,mon)=>{
                const prior=battle.p2.pokemon.find(p=>p.species.id===mon.species.id);
                if (!prior) return penalty;
                if (mon.volatiles.flashfire && !prior.volatiles.flashfire) penalty[0]+=.09;
                if (prior.item==='weaknesspolicy' && !mon.item &&
                    (mon.boosts.atk>prior.boosts.atk || mon.boosts.spa>prior.boosts.spa)) penalty[1]+=.20;
                return penalty;
              },[0,0]);
              const gain=value(work,scenario.known_four)-start-gained[0]-gained[1];
              const weight=weights.get(column);
              abilityCost+=gained[0]*weight;
              policyCost+=gained[1]*weight;
              total+=gain*weight; worst=Math.min(worst,gain); n+=weight;
              columnTotal+=gain/firstSamples;
            } finally { work.destroy(); }
          }
          outcomes.push({choice:column,score:columnTotal,weight:weights.get(column),actions:choiceDetails(battle,1,column)});
        }
        const record = combined.get(key) || {choice:row,actions,sum:0,worst:Infinity,scenarios:0,branches:[],ineffective:[...ineffective]};
        if (policy?.active) record.actor_weight=priors.get(key)||0;
        if (guarded.has(key)) record.guarded=[guarded.get(key)];
        if (policy?.active && preservation.has(key)) record.preservation=preservation.get(key);
        record.ineffective=record.ineffective.filter(slot=>ineffective.has(slot));
        record.incoming ||= [];
        for (const action of record.actions) for (const hit of incomingThreats(battle,0,action,all[scenarioIndex].damage)) {
          if (!record.incoming.some(r=>r.actor===hit.actor && r.move===hit.move && r.target===hit.target)) {
            const source=battle.p2.active.find(mon=>mon && !mon.fainted && mon.species.id===hit.actor);
            const target=battle.p1.active[action.slot];
            record.incoming.push({actor:hit.actor,move:hit.move,target:hit.target,min:hit.min,max:hit.max,
              foe_speed:source.getStat('spe'),own_speed:target.getStat('spe'),hp:target.hp/target.maxhp});
          }
        }
        record.sum+=n ? total/n : 0; record.worst=Math.min(record.worst,worst); record.scenarios++;
        record.ability_cost=(record.ability_cost||0)+(n?abilityCost/n:0)/scenarios.length;
        record.policy_cost=(record.policy_cost||0)+(n?policyCost/n:0)/scenarios.length;
        const adverse=outcomes.slice().sort((a,b)=>a.score-b.score)[0];
        const likely=outcomes.slice().sort((a,b)=>b.weight-a.weight)[0];
        const second=outcomes.filter(r=>r!==adverse).sort((a,b)=>a.score-b.score)[0];
        // Include a common likely reply. Selecting only the worst immediate
        // replies for each root can distort comparisons two turns later.
        const nextReplies=manual?[adverse,likely===adverse?second:likely].filter(Boolean):[adverse,second].filter(Boolean);
        record.branches.push({scenarioIndex,command:row,responses:nextReplies});
        combined.set(key,record);
      }
    } finally { battle.destroy(); }
  }
  const complete=[...combined.values()].filter(row=>row.scenarios===scenarios.length);
  let productive=complete.filter(row=>!hasProductiveAlternative(row,complete,all));
  if (manual && !practice) {
    // A single survivor can still benefit from stalling a timer.
    const expires=effect=>effect?.remaining?.[1]===1;
    const stall=Object.values(ledger.field||{}).some(expires) ||
      Object.values(ledger.sides?.opponent||{}).some(expires) ||
      scenarios.some(s=>s.opponent.some(m=>['tox','psn','brn'].includes(ledger.pokemon?.opponent?.[m.species]?.status)));
    const progress=productive.filter(row=>{
      if (!row.actions.every(a=>PROTECT.has(a.move))) return true;
      if (row.actions.length>1) return stall && row.sum/row.scenarios>=.5;
      if (stall) return true;
      const record=ledger.pokemon?.own?.[row.actions[0]?.actor];
      const heals=scenarios.some(s=>s.own.some(m=>m.species===row.actions[0]?.actor &&
        m.item==='leftovers' && (record?.hp??1)<.94));
      return !record?.protect_chain || heals;
    });
    if (progress.length) productive=progress;
  }
  // Paired comparisons protect against noisy short continuations. Charge for
  // an avoidable pre-action KO or paying a self-drop to finish a low target.
  if (manual) for (const row of productive) {
    const paired=(action,test)=>productive.some(other=>other!==row && other.actions.length===row.actions.length &&
      row.actions.every((a,i)=>a===action ? test(other.actions[i],other) : JSON.stringify(a)===JSON.stringify(other.actions[i])));
    for (const a of row.actions) {
      if (!a.move) continue;
      if (a.spread && !a.mega && all.every(w=>{
        const cells=w.damage.filter(d=>d.side===0 && d.actor===a.actor && d.move===a.move && d.available);
        return cells.some(d=>d.max===0) && cells.filter(d=>d.max>0).length===1;
      }) && paired(a,other=>!other.mega && other.target_side==='foe' && all.every(w=>{
        const hit=w.damage.find(d=>!d.side && d.actor===a.actor && d.move===a.move &&
          d.target===other.target && d.available && d.max>0);
        const focused=w.damage.find(d=>!d.side && d.actor===a.actor && d.move===other.move &&
          d.target===other.target && d.available);
        if(!hit || !focused || !focused.safe_alternative) return false;
        const accuracy=m=>m.accuracy===true?100:Number(m.accuracy);
        return focused.min>=Math.min(hit.min,hit.target_hp) && focused.priority>=hit.priority &&
          accuracy(focused)>=accuracy(hit);
      }))) row.immune_spread_cost=.20;
      // Recoil with a threatened, irreplaceable counter can spend the
      // reserve matchup even if the partner finishes the same target.
      if (row.incoming.some(d=>d.target===a.actor) &&
          paired(a,(other,plan)=>other.kind==='switch' && plan.preservation?.counter &&
            plan.preservation.actor===a.actor && plan.preservation.cover>0) &&
          all.some(w=>w.damage.some(d=>!d.side && d.actor===a.actor && d.move===a.move && d.costly))) {
        row.exposure=.25;
      }
      if (row.incoming.some(d=>d.target===a.actor && d.min>=d.hp) &&
          paired(a,(other,plan)=>PROTECT.has(other.move) && plan.guarded?.some(d=>d.target===a.actor))) row.exposure=.4;
      if (a.mega || a.target_side!=='foe') continue;
      const cell=(world,act)=>world.damage.find(d=>d.side===0 && d.actor===act.actor &&
        d.move===act.move && d.target===act.target && d.available);
      if (all.every(w=>cell(w,a)?.costly) && paired(a,other=>other.target===a.target && other.target_side==='foe' &&
          !other.mega && all.every(w=>{
            const cost=cell(w,a),safe=cell(w,other);
            return safe?.safe_alternative && safe.priority>=cost.priority && safe.min>=safe.target_hp &&
              cost.min>=cost.target_hp && !safe.per_hit &&
              Number(safe.accuracy===true?100:safe.accuracy)>=Number(cost.accuracy===true?100:cost.accuracy);
          }))) row.finishing_cost=.25;
    }
  }
  // Use the learned actor to propose lines and break close ties. Its
  // preference alone should never buy a PokÃ©mon's worth of position value.
  const bonus=row=>policy?.active ? .10*Math.sqrt(row.actor_weight/policy.peak)+
    (row.preservation?.bonus||0)+1.5*(row.continuation_value||0) : 0;
  const risk=row=>(row.exposure||0)+(row.finishing_cost||0)+(row.immune_spread_cost||0);
  const compare=(a,b)=>(b.score+bonus(b)-risk(b))-(a.score+bonus(a)-risk(a));
  const ranked=(productive.length ? productive : complete).map(row=>({
    ...row,score:.65*(row.sum/row.scenarios)+.35*row.worst,
    mean:row.sum/row.scenarios,
  })).sort(compare);
  // Full policy continuations dominate latency. First screen every pair
  // with identical short simulations, then finish only competitive lines.
  if (extended) {
    const shortlist=ranked.slice(0,6);
    search.policy_rollouts.candidates=shortlist.length;
    for (const [index,screen] of screens.entries()) {
      const battle=createPosition(owner,scenarios[index],ledger,index,practice);
      try {
        for (const record of shortlist) {
          let endings=0;
          for (const [i,column] of screen.columns.entries()) {
            battle.prng=new owner.sim.PRNG(seed(index,0));
            const work=owner.advanceBattle(battle,[record.branches[index].command,column]);
            try {
              const outcome=manual.finish(owner,work,1201+index*197+i*31);
              if (outcome===null) search.policy_rollouts.abstained++;
              else {search.policy_rollouts.finished++;endings+=outcome;}
            } finally {work.destroy();}
          }
          record.continuation_value=(record.continuation_value||0)+endings/(screen.columns.length*scenarios.length);
        }
      } finally {battle.destroy();}
    }
    ranked.sort(compare);
  }
  const finalists=audit_moves ? ranked.slice() : ranked.slice(0,3);
  const defense=ranked.find(row=>row.guarded);
  const wind=manual && scenarios.some(s=>s.opponent.some(m=>m.moves.includes('tailwind'))) &&
    ranked.find(row=>row.actions.some(a=>a.move==='tailwind'));
  const challenger=defense && !finalists.includes(defense) ? defense : wind;
  if (challenger && !finalists.includes(challenger)) finalists.push(challenger);
  if (manual && !audit_moves) {
    const critical=ledger.sides?.own?.tailwind?.remaining?.[0]===1;
    const threatened=action=>all.some(w=>w.damage.some(
      d=>d.side===1 && d.target===action.actor && d.available && d.max>=.85*d.target_hp));
    const guards=ranked.filter(row=>row.actions.some(a=>PROTECT.has(a.move) && (critical||threatened(a))));
    const preserve=guards[0];
    const activeGuard=critical && guards.filter(row=>preserve.score-row.score<.35)
      .sort((a,b)=>b.mean-a.mean)[0];
    const reposition=ranked.find(row=>row.actions.some(a=>a.kind==='switch' && threatened(a)));
    for (const candidate of [preserve,activeGuard,reposition]) {
      if (candidate && !finalists.includes(candidate) && finalists.length<6) finalists.push(candidate);
    }
  }
  if (depth===2) for (const record of finalists) {
    const branches=[];
    for (const branch of record.branches) {
      const scenario=scenarios[branch.scenarioIndex];
      const battle=createPosition(owner,scenario,ledger,branch.scenarioIndex,practice);
      try {
        const start=value(battle,scenario.known_four);
        for (const response of branch.responses) for (let sample=0;sample<refinementSamples;sample++) {
          battle.prng=new owner.sim.PRNG(seed(branch.scenarioIndex,sample));
          const work=owner.advanceBattle(battle,[branch.command,response.choice]);
          try {
            branches.push(continuation(owner,work,scenario,search,start,battle.log.length,practice));
          } finally {work.destroy();}
        }
      } finally {battle.destroy();}
    }
    const gains=sharedFollowups(branches);
    if (gains.length) {
      record.one_turn_score=record.score;
      const mean=gains.reduce((a,b)=>a+b,0)/gains.length;
      record.second_turn_mean=mean;
      record.second_turn_worst=Math.min(...gains);
      record.score=.35*record.score+.65*(.65*mean+.35*record.second_turn_worst);
      search.refined_candidates++;
    }
  }
  for (const row of finalists) {
    row.score_components = {
      simulated_position:row.score, tactical_adjustment:-risk(row),
      actor:policy?.active ? .10*Math.sqrt(row.actor_weight/policy.peak) : 0,
      preservation:policy?.active ? row.preservation?.bonus || 0 : 0,
      rollout:policy?.active ? 1.5*(row.continuation_value || 0) : 0,
    };
    row.score-=risk(row);
  }
  if (policy?.active) for (const row of finalists) {
    row.search_score=row.score;
    row.score+=bonus(row);
  }
  let recommendations=finalists.sort((a,b)=>b.score-a.score).slice(0,3).map(({branches,sum,ineffective,...row})=>{
    const threat=branches.flatMap(branch=>branch.responses).sort((a,b)=>a.score-b.score)[0];
    return {...row,adverse_reply:threat.actions};
  });
  if (practice && joint && recommendations.length && !audit_moves && PRACTICE_REVIEWS.has(review)) {
    // Keep the fully scored incumbent available to the watchdog during the
    // optional review. A partial grid never changes the recommendation.
    publishFallback?.({backend:'Pokemon Showdown Champions',scenarios:all,recommendations,
      policy,search:{...search,review:{mode:review,complete:false,changed:false}},
      limitations:['Review deadline reached. Using the completed primary search.']});
    const outcome=require('./live-review.cjs').verify({owner,scenarios,ledger,screens,review,
      anchor:recommendations[0].choice,deadline,createPosition,liveChoices,value,ownChoiceKey});
    const {key,...report}=outcome;
    search.review=report;
    if (report.changed) {
      const choice=screens[0].commands.get(key);
      recommendations=[{choice,actions:screens[0].details.get(key),score:report.margin,
        score_components:{review_margin:report.margin}}];
      if (policy) policy={...policy,active:false,reason:report.reason};
    }
  }
  const selected=new Set(recommendations.map(row=>row.choice));
  const candidate_evidence=[];
  const candidate_counts={};
  const rejected_examples={};
  for (const [key,choice] of screens[0].commands) {
    const row=combined.get(key);
    const refined=finalists.find(r=>r.choice===choice);
    const reason=selected.has(choice)?'selected':
      !screens.every(s=>s.commands.has(key))?'not legal in every scenario':
      !row?'outside tactical shortlist':!productive.includes(row)?'ineffective or no progress':
      refined?'lower score after refinement':'lower first-turn score';
    candidate_counts[reason]=(candidate_counts[reason]||0)+1;
    if (reason!=='selected' && (rejected_examples[reason]||[]).length<3) {
      (rejected_examples[reason]||=[]).push(screens[0].details.get(key));
    }
    if (audit_moves ? common.includes(key) : reason!=='selected'&&!['outside tactical shortlist','not legal in every scenario'].includes(reason))
      candidate_evidence.push({actions:screens[0].details.get(key),choice,reason,
        ...(row?{mean:row.sum/row.scenarios,worst:row.worst,ability_cost:row.ability_cost,policy_cost:row.policy_cost,
          immune_spread_cost:row.immune_spread_cost,finishing_cost:row.finishing_cost,exposure:row.exposure}:{}),
        ...(refined?{final_score:refined.score,second_turn_mean:refined.second_turn_mean,second_turn_worst:refined.second_turn_worst,
          replies:refined.branches.map(x=>x.responses.map(y=>({actions:y.actions,position_value:y.score})))}:{})});
  }
  search.candidate_evidence=candidate_evidence;
  search.candidate_counts=candidate_counts;
  search.rejected_examples=rejected_examples;
  search.reply_weight_kind='Relative weights among screened replies, not calibrated probabilities.';
  return {backend:'Pokemon Showdown Champions',scenarios:all,recommendations,search,policy,
    limitations:['Finite joint-action shortlist and heuristic position values. Up to six live lines receive bounded two-turn refinement. Fully accounted endgames with a lone survivor and no reserves use up to two further fixed-policy turns.',
      'Assumed sets and stat points are counterfactuals, not hidden game information.',
      (manual ? 'Your reserves require confirmation. Opposing switches may include preview hypotheses. ' :
        'Only previously observed battle members are switch candidates. ')+
      'Continuations include one forced replacement. Follow-ups are shared across matching views. No calibrated win probabilities. Mega availability can be unobserved. Damage intervals precede this turnâ€™s Mega changes and exclude ordinary critical hits.']};
}

// Offline preview starts from a real team-preview request. Entry abilities,
// field effects, Mega choices and both reserves then follow simulator rules.
function checkOpenings(owner, {teams, lineups}) {
  if (!Array.isArray(teams) || teams.length!==2 || !Array.isArray(lineups) || lineups.length!==2)
    throw new Error('Supply two full teams and their shortlisted lineups');
  const format=owner.format().id;
  const sides=teams.map(input=>{
    const validated=owner.team(input, format);
    if (!validated.valid) throw new Error(validated.problems.join(', '));
    if (validated.team.length!==6) throw new Error('Opening checks require six per side');
    return validated.team;
  });
  for (const options of lineups) {
    if (!Array.isArray(options) || options.length!==2 || options.some(four=>
      !Array.isArray(four) || four.length!==4 || new Set(four).size!==4 ||
      four.some(i=>!Number.isInteger(i) || i<1 || i>6))) throw new Error('Invalid bring-four shortlist');
  }
  const root=new owner.sim.Battle({formatid:format, seed:[14,11,29,6], send(){},
    p1:{name:'Player 1',team:sides[0]},p2:{name:'Player 2',team:sides[1]}});
  const cells=[];
  try {
    for (const [i,own] of lineups[0].entries()) for (const [j,foe] of lineups[1].entries()) {
      const battle=owner.advanceBattle(root,[own,foe].map(four=>'team '+four.join('')));
      try {
        const legal=battle.sides.map((_,side)=>owner.legal(battle,side));
        const [rows,columns]=legal.map((choices,side)=>screen(battle,side,choices,[],6));
        let best;
        for (const row of rows) {
          const gains=columns.map(column=>{
            let sum=0;
            for (let sample=0;sample<2;sample++) {
              battle.prng=new owner.sim.PRNG([91,17,23,sample+1]);
              const work=owner.advanceBattle(battle,[row,column]);
              try {sum+=value(work);} finally {work.destroy();}
            }
            return sum/2;
          });
          const worst=Math.min(...gains);
          const score=.65*gains.reduce((a,b)=>a+b,0)/gains.length+.35*worst;
          if (!best || score>best.score) best={score,actions:choiceDetails(battle,0,row),
            adverse_reply:choiceDetails(battle,1,columns[gains.indexOf(worst)])};
        }
        cells.push({own:i,foe:j,...best,legal:legal.map(list=>list.length),
          sampled_pairs:rows.length*columns.length,seeds:2});
      } finally {battle.destroy();}
    }
    return cells;
  } finally {root.destroy();}
}

module.exports = {analyzeLive,createPosition,value,liveChoices,ownChoiceKey,sharedFollowups,checkOpenings,jointImpact,replyWeights,canFake,supportCoverage};
