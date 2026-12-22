// Post-hoc study. Lock the four from a completed simulation and vary only the leads.
'use strict'
const fs=require('node:fs'),assert=require('node:assert/strict')
const {play,prepare,stream}=require('./md_battles.cjs')
const actor=require('../src/python/kirlia/resources/md-actor.json')
const preview=require('../src/python/kirlia/resources/md-preview.json')
const base='out/engine/md/full-games'
const digest=require('node:crypto').createHash('sha256').update(fs.readFileSync('src/python/kirlia/resources/md-preview.json')).digest('hex')
const root=base+'/box-32-81226-actor-'+preview.actor_sha256.slice(0,10)+'-preview-'+digest.slice(0,10)+'-pairs'
const {teams}=JSON.parse(fs.readFileSync(root+'/manifest.json'))
const keys=['5b7b19f2ef5742c5','903167c3e97a2ffa']
const sets=prepare(Object.fromEntries(keys.map(id=>[id,teams[id]])))
const config={policies:[actor,actor],previews:[preview,preview]}
const example=play(['study',...keys,1560021884,0],sets,false,null,config)
assert.deepEqual(example.order,['1425','3624'])
assert.equal(example.winner,'B')
const out=base+'/checks-'+digest.slice(0,10)
fs.mkdirSync(out,{recursive:true})
fs.writeFileSync(out+'/example.log',example.log.replace(/^\|t:.*\n/gm,''))
const report={preview:digest,teams:keys,chosen:example.order,seed:270309,gamesPerLine:128,lines:{}}
const members=[...example.order[0]].sort()
for(const x of members) for(const y of members){
  if(y<=x) continue
  const order=x+y+members.filter(m=>m!==x&&m!==y).join('')
  const leads=[x,y].map(i=>sets[keys[0]][+i-1].species)
  const results={leads}
  for(const mode of ['trained','variable']){
    const rng=stream(report.seed)
    let wins=0
    for(let j=0;j<report.gamesPerLine;j++){
      const intervention={previewOrder:order}
      const game=play(['study',...keys,Math.floor(rng()*2147483647),0],sets,false,intervention,
        mode==='trained'?config:{...config,previews:[preview,null]})
      assert.equal(intervention.selected,example.order[0])
      assert.equal(game.order[0],order)
      if(mode==='trained') assert.equal(game.order[1],example.order[1])
      assert.ok(game.ended && !game.retries && game.winner)
      wins+=Number(game.winner==='A')
    }
    results[mode]=wins
  }
  report.lines[order]=results
  console.log(order,results)
}
fs.writeFileSync(out+'/leads.json',JSON.stringify(report,null,2))
