// Offline open-sheet scrimmages. No phone, network, saved learner logs or future RNG.
'use strict'
const fs = require('node:fs')
const {createHash}=require('node:crypto')
const policy = require('./md_policy.cjs')
const preview = require('./md_preview.cjs')
const sim = require('../out/engine/md/upstream/dist/sim')
const {extractChannelMessages} = require('../out/engine/md/upstream/dist/sim/battle')
const formatid = 'gen9championsvgc2026regmd'
const validator = new sim.TeamValidator(formatid)
const dex = sim.Dex.mod('champions')
const {command,stream,style,edge}=require('../src/python/kirlia/simulator/md_actions.cjs')
function pick(side, rnd) {
  // Species and own sets only. Opposing chosen four are unknown.
  const rows = side.pokemon.map((m,i) => {
    const attacking = m.moves.map(id => dex.moves.get(id)).filter(x => x.category!=='Status')
    const pressure = side.foe.pokemon.reduce((n,f) => n +
      Math.max(0,...attacking.map(x=>edge(x.type,f))) -
      0.55*Math.max(...f.getTypes().map(t=>edge(t,m))),0)/6
    const setup = m.hasMove('tailwind') || m.hasMove('trickroom') || m.hasMove('fakeout') || m.hasAbility('intimidate')
    const bring = pressure + (m.canMegaEvo ? .38 : 0) + (setup ? .23 : 0) + 1.8*rnd()
    return {i:i+1,bring,lead:rnd()+.7*Number(setup)}
  }).sort((a,b)=>b.bring-a.bring).slice(0,4).sort((a,b)=>b.lead-a.lead)
  return rows.map(x=>x.i).join('')
}
function play(job,teams,stress=false,study=null,config=null) {
  const [group,x,y,seed,swap]=job
  const chance=stream(seed)
  const prng=[0,1,2,3].map(()=>Math.floor(chance()*65536))
  const random=[stream(seed^0x3ffe),stream(seed^0x7ad3)]
  const styles=random.map(style)
  if (stress) for (const policy of styles) {
    policy.guard+=.14
    policy.pivot+=.22
    policy.noise*=.7
    policy.setup+=.2
  }
  if (swap) {random.reverse(); styles.reverse()}
  const ids=swap?[y,x]:[x,y]
  const actors=[0,1].map(i=>{
    const params = config?.policies?.[i]
    return params ? {policy:params, sample:config.sample, rnd:stream(seed^(i?0xf1234:0xa191)),
      trace:config.train ? [] : null,decisions:0,changed:0} : null
  })
  const b = new sim.Battle({formatid, seed:prng, send(){},
    p1:{name:'A',team:structuredClone(teams[ids[0]])},p2:{name:'B',team:structuredClone(teams[ids[1]])}})
  try {
    // Keep later move randomness aligned with the historical selector.
    const prior=b.sides.map((s,i)=>pick(s,random[i]))
    const traces=[]
    const order=b.sides.map((s,i)=>{
      const params=config?.previews?.[i]
      if(!params) return prior[i]
      const data=preview.encode(b.dex,s.pokemon,s.foe.pokemon.map(m=>m.species))
      const rng=config.previewTrain ? stream(createHash('sha256').update('preview/'+seed+'/'+i).digest().readUInt32LE()) : null
      const plan=preview.choose(data,params,rng)
      const leads=config.forcedLeads?.[ids[i]]
      if(leads){
        if(config.train||config.previewTrain||!Array.isArray(leads)||leads.length!==2||new Set(leads).size!==2)
          throw Error('Invalid lead study')
        const positions=leads.map(id=>s.pokemon.findIndex(m=>m.species.id===id))
        const indices=preview.actions.map((a,j)=>j).filter(j=>positions.every(k=>preview.actions[j].slice(0,2).includes(k)))
        if(indices.length!==6)throw Error('Lead absent from roster')
        const best=indices.reduce((a,j)=>plan.logits[j]>plan.logits[a]?j:a)
        return preview.actions[best].map(k=>k+1).join('')
      }
      if(rng) traces.push([plan.choice,plan.logp,Buffer.from(data.buffer).toString('base64')])
      // Offline counterfactuals only. Never substitute a forced order into a rollout.
      if(study?.previewOrder && i===0){
        const forced=study.previewOrder
        if(config.train || config.previewTrain || !/^[1-6]{4}$/.test(forced) || new Set(forced).size!==4)
          throw Error('Invalid preview intervention')
        study.selected=plan.order
        return forced
      }
      return plan.order
    })
    let retries=0, requests=0, disclosedTraps=0
    const limit=config?.extendedStudy && !config.train && !config.previewTrain ? 200 : 60
    while (!b.ended && b.turn<=limit && ++requests<=limit*3+20) {
      const cmds=b.sides.map((s,i)=>!s.requestState ? null :
        s.activeRequest.teamPreview ? 'team '+order[i] : command(b,s,random[i],styles[i],actors[i]))
      if (study && b.turn===study.turn && b.requestState==='move') {
        study.before=[...cmds]
        if (study.seed) b.prng=new sim.PRNG(study.seed)
        if (study.replacement) cmds[0]=cmds[0].split(', ')[0]+', '+study.replacement
      }
      if (!cmds.some(Boolean)) throw Error('stalled request')
      for (const [i,cmd] of cmds.entries()) {
        if (!cmd) continue
        const s=b.sides[i]
        if (!b.choose(s.id,cmd)) {
          // Shadow Tag may be hidden in the initial request. Only restrict the
          // actor after Showdown explicitly rejects a switch and updates the request.
          if (config && !config.train && s.choice.error.includes('is trapped') &&
              s.activeRequest?.active?.some(a=>a.trapped)) {
            disclosedTraps++
            const alternate=command(b,s,random[i],styles[i],actors[i])
            if (b.choose(s.id,alternate)) continue
          }
          retries++
          if (!b.choose(s.id,'default')) throw Error(s.choice.error)
        }
      }
    }
    const log=extractChannelMessages(b.log.join('\n'),[0])[0].join('\n')
    const stats=actors.map(a=>a && [a.decisions,a.changed,a.trace])
    return {job,order,turns:b.turn,retries,disclosedTraps,ended:b.ended,winner:b.winner||'',log,...(config?{stats}:{}),
      ...(config?.previews?{prior,traces}:{})}
  } finally {b.destroy()}
}
function prepare(teams) {
  const prepared={}
  for (const [id,t] of Object.entries(teams)) {
    const sets=sim.Teams.import(t.paste)
    const errors=validator.validateTeam(sets)
    if (errors?.length) throw Error(t.name+' '+errors.join(' '))
    prepared[id]=sets
  }
  return prepared
}
if (require.main===module) {
  const {teams,jobs,stress,config}=JSON.parse(fs.readFileSync(0,'utf8'))
  const prepared=prepare(teams)
  for(const p of config?.policies || []) if(p) policy.validate(p)
  for(const p of config?.previews || []) if(p) preview.validate(p)
  for (const job of jobs) {
    const result=play(job,prepared,stress,null,config)
    if(config?.brief) delete result.log
    process.stdout.write(JSON.stringify(result)+'\n')
  }
}
module.exports={play,prepare,stream}
