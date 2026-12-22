// Explanatory case chosen after the sweep. Not an independent model test.
const {play,prepare,stream} = require('./md_battles.cjs')
const fs=require('node:fs'), assert=require('node:assert/strict')
const root='out/engine/md/full-games/box-32-81226'
const {teams}=JSON.parse(fs.readFileSync(root+'/manifest.json'))
const job=['box','8e1961adac127c26','aec0df3589fb98c4',333611181,0]
const sets=prepare(Object.fromEntries(job.slice(1,3).map(id=>[id,teams[id]])))
const study={turn:2}
const base=play(job,sets,false,study)
assert.deepEqual(base.order,['2351','3241'])
assert.equal(sets[job[1]][4].species,'Primarina')
assert.match(base.log,/\|-crit\|p2a: Garchomp/)
fs.writeFileSync(root+'/example.log',base.log)
const rnd=stream(1800)
const result={stay:{wins:0,losingBoth:0},switch:{wins:0,losingBoth:0}}
for (let i=0;i<128;i++) {
  const seed=Array.from({length:4},()=>Math.floor(rnd()*65536))
  for (const key of ['stay','switch']) {
    const config={turn:2,seed,replacement:key==='switch'?'switch 3':null}
    const r=play(job,sets,false,config)
    assert.deepEqual(config.before,study.before)
    assert.ok(r.ended && !r.retries && r.winner)
    let t=r.log.split('|turn|2')[1].split('|turn|3')[0]
    if (key==='switch') assert.match(t,/\|switch\|p1b: Primarina/)
    result[key].wins+=Number(r.winner==='A')
    result[key].losingBoth+=Number((t.match(/\|faint\|p1/g)||[]).length>=2)
  }
}
console.log(study,result)
