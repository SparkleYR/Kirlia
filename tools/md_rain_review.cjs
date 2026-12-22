// Completed-game counterfactual. Only the public format and frozen actor are loaded.
'use strict'
const sim=require('../out/engine/md/upstream/dist/sim')
const {command,stream,style}=require('../src/python/kirlia/simulator/md_actions.cjs')
const policy=require('../src/python/kirlia/resources/md-actor.json')
const {paste}=require('../src/python/kirlia/resources/md-practice.json')
const formatid=policy.format
const own=sim.Teams.import(paste)
const foe=sim.Teams.import(`Pelipper @ Sitrus Berry
Ability: Drizzle
Level: 50
EVs: 32 HP / 32 SpA / 2 SpD
Modest Nature
- Hurricane
- Wide Guard
- Weather Ball
- Tailwind

Swampert @ Assault Vest
Ability: Torrent
Level: 50
EVs: 32 HP / 32 Atk / 2 SpD
Adamant Nature
- Earthquake
- Waterfall
- Ice Punch
- High Horsepower

Archaludon @ Leftovers
Ability: Stamina
Level: 50
EVs: 32 HP / 32 SpA / 2 SpD
Modest Nature
- Dragon Pulse
- Electro Shot
- Flash Cannon
- Protect

Charizard @ Charizardite Y
Ability: Blaze
Level: 50
EVs: 2 HP / 32 SpA / 32 Spe
Timid Nature
- Heat Wave
- Solar Beam
- Air Slash
- Protect

Grimmsnarl @ Light Clay
Ability: Prankster
Level: 50
EVs: 32 HP / 32 Def / 2 SpD
Impish Nature
- Reflect
- Light Screen
- Spirit Break
- Protect

Venusaur @ Life Orb
Ability: Chlorophyll
Level: 50
EVs: 2 HP / 32 SpA / 32 Spe
Modest Nature
- Sludge Bomb
- Energy Ball
- Sleep Powder
- Protect`)
for(const team of [own,foe]){
  const errors=new sim.TeamValidator(formatid).validateTeam(team)
  if(errors)throw Error(errors.join(' '))
}
const lines={
  spread:'move 2, move 3 1',
  split:'move 1 2, move 3 1',
  focus:'move 1 2, move 4 2',
  switch:'move 1 2, switch 3',
  water:'move 1 2, switch 4',
  removeRain:'move 1 1, switch 3',
  removeRainWater:'move 1 1, switch 4',
  spreadSwitch:'move 2, switch 3',
  spreadWater:'move 2, switch 4',
  wind:'move 3, move 3 1',
  shield:'move 4, move 3 1'
}
function choose(b,cmds){
  const pending=b.sides.map(s=>!!s.requestState)
  for(const [i,cmd] of cmds.entries()){
    if(!pending[i])continue
    const s=b.sides[i]
    if(!cmd||!b.choose(s.id,cmd))throw Error('Turn '+b.turn+' '+s.id+' '+cmd+' '+s.choice.error)
  }
}
function root(profile) {
  const enemy=structuredClone(foe)
  if(profile==='bulk'){
    enemy[2].evs={hp:32,spa:2,spd:32}
    enemy[1].evs={spe:32,atk:32,hp:2}
  }
  if(profile==='speed'){
    enemy[2].evs={spe:32,spa:32,hp:2}
    enemy[2].nature='Timid'
    enemy[3].nature='Modest'
  }
  const errors=new sim.TeamValidator(formatid).validateTeam(enemy)
  if(errors)throw Error(errors.join(' '))
  const b=new sim.Battle({formatid,seed:[11,21,31,41],send(){},
    p1:{name:'Player',team:structuredClone(own)},p2:{name:'Other',team:enemy}})
  choose(b,['team 1345','team 1234'])
  choose(b,['move 2 mega, move 2 2','move 1 2, switch 3'])
  if(b.turn!==2 || b.requestState!=='move'||b.p2.active[1].boosts.def!==2)throw Error('Turn-one board mismatch')
  // Anchor the actual decision. Correct random turn-one HP, berry and confusion.
  const [m,r]=b.p1.active,[p,a]=b.p2.active
  m.hp=m.maxhp
  r.hp=94
  if(!r.volatiles.confusion)r.addVolatile('confusion',p)
  p.hp=Math.round(p.maxhp*.53)
  p.clearItem()
  a.hp=Math.round(a.maxhp*.87)
  return b
}
function play(initial,seed,line,response){
  const b=sim.Battle.fromJSON(initial)
  const rnd=stream(seed)
  b.prng=new sim.PRNG([0,1,2,3].map(()=>Math.floor(rnd()*65536)))
  const agents=b.sides.map((s,i)=>{
    const r=stream(seed^(i?0x37c1:0xb91e))
    return {r,style:style(r),actor:{policy,sample:false,decisions:0,changed:0}}
  })
  try {
    b.p1.active[1].volatiles.confusion.time=2+seed%4
    const start=b.log.length
    choose(b,[lines[line],response])

    for(let n=0;!b.ended && b.turn<40 && n<120;n++){
      const cmds=b.sides.map((s,i)=>{
        if(!s.requestState)return null
        // In the game Charizard came in when Pelipper fainted.
        if(i===1 && s.activeRequest.forceSwitch?.[0] && !s.activeRequest.forceSwitch[1] &&
           s.pokemon[3]?.species.id==='charizard' && !s.pokemon[3].fainted)return 'switch 4, pass'
        const {r,style,actor}=agents[i]
        return command(b,s,r,style,actor)
      })
      choose(b,cmds)
    }
    const log=b.log.slice(start)
    return {win:b.winner==='Player',ended:b.ended,turns:b.turn,critical:log.some(l=>l.startsWith('|-crit|')),
      log:log.filter(l=>/^\|(move|switch|turn|faint|win|-mega|-miss|-crit|cant|-activate|-weather|tie)\|/.test(l))}
  } finally {b.destroy()}
}
const responses={guard:'move 2, move 1 2',pressure:'move 1 2, move 1 1',scout:'move 1 2, move 4',
  punish:'move 3 2, move 2 2'}
function study(count=32){
  const summary={}, examples={}
  for(const profile of ['standard','bulk','speed']){
    const b=root(profile),snapshot=JSON.parse(JSON.stringify(b.toJSON()))
    b.destroy()
    for(const [reply,cmd] of Object.entries(responses)){
      const key=profile+'-'+reply
      summary[key]={}
      for(const line of Object.keys(lines)){
        let wins=0,unfinished=0
        for(let i=0;i<count;i++){
          const seed=12101+7919*i
          const result=play(structuredClone(snapshot),seed,line,cmd)
          wins+=result.win
          unfinished+=!result.ended
          if(key==='standard-guard'&&result.win&&!result.critical&&!examples[line]&&
            !result.log.some(l=>l.startsWith('|-miss|'))) examples[line]={seed,...result}
        }
        summary[key][line]={wins,count,unfinished}
      }
    }
  }
  return {lines,responses,summary,examples}
}
function stress(count=32){
  const replies={bothGuard:'move 2, move 4',speed:'move 4, move 4',
    sunSwitch:'switch 4, move 1 1',groundSwitch:'switch 3, move 1 1'}
  const summary={}
  for(const profile of ['standard','bulk','speed']){
    const b=root(profile),snapshot=JSON.parse(JSON.stringify(b.toJSON()))
    b.destroy()
    for(const [reply,cmd] of Object.entries(replies)){
      const row=summary[profile+'-'+reply]={}
      for(const line of ['spread','switch','removeRain','spreadSwitch']){
        let wins=0,unfinished=0
        for(let i=0;i<count;i++){
          const game=play(structuredClone(snapshot),1900201+7919*i,line,cmd)
          wins+=game.win
          unfinished+=!game.ended
        }
        row[line]={wins,count,unfinished}
      }
    }
  }
  return {replies,summary}
}
module.exports={root,play,study,stress,lines,responses}
if(require.main===module)console.log(JSON.stringify(study(Number(process.argv[2]||32)),null,2))
