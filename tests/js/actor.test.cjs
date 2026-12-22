'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const actor = require('../../tools/md_policy.cjs')
const policy = require('../../src/python/kirlia/resources/md-actor.json')

test('rain rematch preserves Rillaboom for the endgame against Wide Guard', {
  skip: !fs.existsSync('out/engine/md/upstream/dist/sim')
}, () => {
  const {root,play,responses}=require('../../tools/md_rain_review.cjs')
  const battle=root('standard')
  const state=JSON.parse(JSON.stringify(battle.toJSON()))
  battle.destroy()
  const game=play(state,43777,'removeRain',responses.guard)
  assert.ok(game.win && game.ended && !game.critical)
  assert.ok(!game.log.some(line=>line.startsWith('|-miss|')))
  assert.ok(game.log.includes('|move|p1b: Rillaboom|Grassy Glide|p2b: Swampert'))
})

test('actor checks the format and feature order before selection', () => {
  assert.equal(actor.validate(policy), policy)
  assert.throws(() => actor.validate({...policy,format:'gen9vgc'}))
  assert.throws(() => actor.validate({...policy,features:[...policy.features].reverse()}))
  assert.throws(() => actor.validate({...policy,weights:[NaN]}))
})
test('public case reselects legally after a disclosed trap', {
  skip: !fs.existsSync('out/engine/md/upstream/dist/sim')
}, () => {
  const {play,prepare}=require('../../tools/md_battles.cjs')
  const {job,teams}=require('../fixtures/engine/trapped-match.json')
  const sets=prepare(teams)
  const first=play(job,sets,false,null,{policies:[policy,null]})
  const repeat=play(job,sets,false,null,{policies:[policy,null]})
  assert.equal(first.disclosedTraps,1)
  assert.equal(first.retries,0)
  assert.equal(first.ended,true)
  assert.equal(first.winner,repeat.winner)
  assert.deepEqual(first.stats, repeat.stats)
  assert.equal(first.log.replace(/^\|t:.*$/gm,''),repeat.log.replace(/^\|t:.*$/gm,''))
  assert.ok(first.stats[0][1]>0)
})


test('Tailwind and paralysis affect the speed estimate exactly once', () => {
  const p={getStat:()=>378, boosts:{spe:0}, species:{baseStats:{spe:120}}, side:{sideConditions:{tailwind:{}}}}
  assert.equal(actor.effectiveSpeed(p,true),378)
  assert.equal(actor.effectiveSpeed(p,false),310)
  p.status='par'
  p.getStat=()=>189
  assert.equal(actor.effectiveSpeed(p,true),189)
  assert.equal(actor.effectiveSpeed(p,false),155)
})
