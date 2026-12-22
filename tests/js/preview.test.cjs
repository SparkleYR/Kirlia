'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const preview=require('../../tools/md_preview.cjs')
const installed=fs.existsSync('out/engine/md/upstream/dist/sim')
const actor=require('../../src/python/kirlia/resources/md-actor.json')
const {job,teams}=require('../fixtures/engine/trapped-match.json')
test('each bring has six distinct lead choices',()=>{
  const plans=new Set(),fours=new Set()
  for(const plan of preview.actions){
    assert.equal(new Set(plan).size,4)
    assert.ok(plan.every(i=>i>=0&&i<6))
    const four=[...plan].sort().join('')
    fours.add(four)
    plans.add(four+'-'+plan.slice(0,2).sort().join(''))
  }
  assert.equal(fours.size,15)
  assert.equal(plans.size,90)
})
test('checkpoint order, action space and finite weights are required',()=>{
  const p=preview.initial()
  assert.equal(preview.validate(p),p)
  for(const change of [{version:2},{k:15},{format:'other'},{features:p.features.slice(1)},{weights:p.weights.map(()=>Infinity)}])
    assert.throws(()=>preview.validate({...p,...change}))
})
test('head controls leads and back pair jointly, and logs the sampled probability',()=>{
  const p=preview.initial()
  const rows=new Float32Array(p.features.length*p.k)
  rows[p.features.length*56]=1
  assert.equal(preview.choose(rows,p).choice,56)
  assert.equal(preview.choose(rows,p,()=>0).choice,0)
  const tail=preview.choose(rows,p,()=>.99999)
  assert.equal(tail.choice,89)
  assert.ok(Math.abs(tail.logp+Math.log(89+Math.exp(p.weights[0])))<1e-6)
})
test('opposing hidden sets do not change preview, and the simulator deploys the chosen leads',{skip:!installed},()=>{
  const {play,prepare}=require('../../tools/md_battles.cjs')
  const policy=preview.initial()
  const config={policies:[actor,actor],previews:[policy,policy],previewTrain:true}
  const original=prepare(teams)
  const a=play(job,original,false,null,config)
  const changed=structuredClone(teams)
  const opponent=job[job[4]?1:2]
  changed[opponent].paste=changed[opponent].paste.replace('Choice Scarf','Choice Specs').replace('Ancient Power','Protect').replace('Timid Nature','Quiet Nature')
  assert.notEqual(changed[opponent].paste,teams[opponent].paste)
  const b=play(job,prepare(changed),false,null,config)
  assert.deepEqual(a.traces[0],b.traces[0])
  assert.equal(a.order[0],b.order[0])
  assert.equal(a.ended,true)
  for(const i of [0,1]){
    const own=original[job[1+(i^job[4])]]
    const starts=a.log.split('\n').filter(l=>l.startsWith('|switch|p'+(i+1))).slice(0,2)
    assert.equal(starts.length,2)
    for(const [j,line] of starts.entries()) assert.ok(line.includes(own[+a.order[i][j]-1].species))
  }
})
test('packaged policy changes preview on an actual public matchup',{skip:!installed},()=>{
  const {play,prepare}=require('../../tools/md_battles.cjs')
  const p=preview.validate(require('../../src/python/kirlia/resources/md-preview.json'))
  const result=play(job,prepare(teams),false,null,{policies:[actor,actor],previews:[p,p]})
  assert.notDeepEqual(result.order,result.prior)
  assert.equal(result.ended,true)
  assert.equal(result.retries,0)
})
test('manual preview exactly matches both sides of an offline public matchup',{skip:!installed},()=>{
  const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs')
  const {play,prepare}=require('../../tools/md_battles.cjs')
  const p=require('../../src/python/kirlia/resources/md-preview.json')
  const sim=new Simulator(require('node:path').resolve('out/engine/md/upstream'),p.format)
  const sets=prepare(teams)
  const result=play(job,sets,false,null,{policies:[actor,actor],previews:[p,p]})
  for(const i of [0,1]){
    const own=sets[job[1+(i^job[4])]]
    const foe=sets[job[1+((1-i)^job[4])]].map(m=>m.species)
    const plan=sim.dispatch({op:'policy-preview',own,foe})
    const ids=own.map(m=>sim.sim.Dex.species.get(m.species).id)
    assert.deepEqual(plan.recommended.command,[...result.order[i]].map(n=>ids[n-1]))
    assert.equal(plan.policy.candidates,90)
  }
})
test('replay comparisons cannot inject orders into training',{skip:!installed},()=>{
  const {play,prepare}=require('../../tools/md_battles.cjs')
  const p=preview.initial()
  const config={policies:[actor,actor],previews:[p,p]}
  const sets=prepare(teams)
  assert.throws(()=>play(job,sets,false,{previewOrder:'1234'},{...config,previewTrain:true}),/Invalid preview/)
  assert.throws(()=>play(job,sets,false,{previewOrder:'1134'},config),/Invalid preview/)
  const study={previewOrder:'1234'}
  const game=play(job,sets,false,study,config)
  assert.equal(game.order[0],'1234')
  assert.equal(study.selected,play(job,sets,false,null,config).order[0])
})
