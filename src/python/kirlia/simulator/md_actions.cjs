// Shared proposal generator for self-play and manual inference.
'use strict'
const policy=require('./md_policy.cjs')
function style(r) {
  return {noise:.18+r()*.66,pivot:r()*.32,guard:.09+r()*.22,setup:.8+r()*.75}
}
function stream(seed) {
  return () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0) / 4294967296)
}
const alive = m => m && !m.fainted && m.hp > 0
const hp = m => m.hp/m.maxhp
function edge(type, m) {
  const dex=m.battle.dex
  return dex.getImmunity(type,m) ? 2 ** dex.getEffectiveness(type,m) : 0
}
function risk(m, foes) {
  return foes.reduce((sum, f)=>sum+Math.max(...f.getTypes().map(t=>edge(t,m))),0)
}
const guards = new Set(['protect','detect','spikyshield','banefulbunker','kingsshield','silktrap'])
function options(b,side,i,rnd,style) {
  const mon=side.active[i], req=side.activeRequest, a=req.active?.[i]
  const foe=side.foe.active.filter(alive)
  const actions=[]
  const push=(cmd,score,extra={})=>actions.push({cmd,base:score,score:score+style.noise*rnd(),...extra})
  if (req.forceSwitch && !req.forceSwitch[i]) return [{cmd:'pass',score:0}]
  if (!req.forceSwitch && (!alive(mon) || mon.volatiles.commanding)) return [{cmd:'pass',score:0}]
  if (req.forceSwitch || !a.trapped) {
    for (const [j,res] of side.pokemon.entries()) {
      if (!alive(res)||res.isActive) continue
      const score = req.forceSwitch ? 2+hp(res)-.22*risk(res,foe) :
        -.86+.32*(risk(mon,foe)-risk(res,foe))+.24*hp(res)+style.pivot+(res.hasAbility('intimidate')?.18:0)
      push('switch '+(j+1),score,{switch:j})
    }
    if (req.forceSwitch) {
      push('pass',-9)
      return actions
    }
  }
  const mega = a.canMegaEvo ? ' mega' : a.canMegaEvoX ? ' megax' : a.canMegaEvoY ? ' megay' : ''
  const stay = mon.hasAbility('innerfocus') && mon.hasMove('tailwind') && !side.sideConditions.tailwind &&
    foe.some(f=>f.activeMoveActions===0 && f.hasMove('fakeout'))
  const evolve = mega && !stay ? mega : ''
  for (const [j,info] of a.moves.entries()) {
    if (info.disabled) continue
    const move=b.dex.moves.get(info.id)
    const id=move.id
    const targeted=b.actions.targetTypeChoices(info.target)
    let targets = targeted ? [1,2].filter(loc=>alive(side.foe.active[loc-1]) && b.validTargetLoc(loc,mon,info.target)) : [0]
    if (['adjacentAlly','adjacentAllyOrSelf'].includes(info.target) && alive(side.active[1-i])) targets=[i-2]
    for (const loc of targets) {
      const cmd='move '+(j+1)+(loc?' '+loc:'')+evolve
      const target=loc>0?side.foe.active[loc-1]:null
      const all=target?[target]:foe
      let score
      if (move.category==='Status') {
        score=.13
        if (guards.has(id)) score=mon.volatiles.stall || !alive(side.active[1-i]) ? -2 :
          (rnd()<style.guard ? 1.14+.09*risk(mon,foe):.04)
        if (id==='tailwind') score=side.sideConditions.tailwind ? -3 : foe.length>1?style.setup: .25
        if (id==='trickroom') score=b.field.pseudoWeather.trickroom ? -.55 :
          (foe.reduce((n,f)=>n+f.species.baseStats.spe,0)/foe.length>mon.species.baseStats.spe ? style.setup : .06)
        if (['followme','ragepowder','wideguard','helpinghand','coaching'].includes(id)) score=alive(side.active[1-i]) && rnd()<.38 ? 1.04 : .02
        if (move.heal) score=hp(mon)<.55?1.14:-1
        if (move.status && target) score=target.status ? -1 : .72*move.accuracy/100
        if (['spore','sleeppowder'].includes(id) && target && !target.status && !target.hasType('Grass')) score=1.45
        if (id==='partingshot') score=side.pokemon.some(x=>alive(x)&&!x.isActive) ? .56+style.pivot:.1
        if (['swordsdance','calmmind','nastyplot','dragondance','quiverdance','irondefense'].includes(id))
          score=hp(mon)>.7 && !Object.values(mon.boosts).some(n=>n>=2) ? .81 : -.6
        if (id==='haze') score=foe.some(f=>Object.values(f.boosts).some(n=>n>=2)) ? 1.42 : -1
        if (id==='taunt' && target) score=target.volatiles.taunt ? -1 : .48
      } else {
        const air=(mon.hasAbility('aerilate') || (evolve && mon.species.id==='salamence'))
        const type=move.type==='Normal' && air?'Flying':move.flags.sound && mon.hasAbility('liquidvoice')?'Water':move.type
        const phys=move.category==='Physical'
        let power=move.basePower || 65
        if (id==='dragonenergy'||id==='waterspout'||id==='eruption') power=150*hp(mon)
        if (id==='acrobatics'&&!mon.item) power*=2
        if (id==='grassyglide'&&b.field.terrain==='grassy') power*=1.4
        const attack=mon.getStat(move.overrideOffensiveStat || (phys?'atk':'spa'),false,true)
        if (phys && mon.status==='brn' && !mon.hasAbility('guts')) power*=.5
        if (mon.hasType(type)) power*=1.5
        if (move.type==='Normal'&&air) power*=1.2
        const acc=move.accuracy===true ? 1:move.accuracy/100
        score=0
        for (const f of all) {
          const def=move.overrideDefensiveStat || (phys?'def':'spd')
          const n=f.boosts[def]
          const defense=(f.species.baseStats[def]+32)*(n<0?2/(2-n):(2+n)/2)
          const frac=(.44*power*attack/defense+2)*edge(type,f)*(all.length>1?.75:1)/(f.species.baseStats.hp+93)
          score+=acc*(Math.min(hp(f),frac)*1.45+(frac>=hp(f)*.93 && frac>0?.7:0))
          if (frac && move.priority>0) score+=.17
        }
        if (info.target==='allAdjacent' && alive(side.active[1-i])) score-=.42*edge(type,side.active[1-i])
        if (move.selfSwitch) score+=style.pivot
        if (id==='fakeout') score=mon.activeMoveActions===0 && target && !target.hasType('Ghost') ? 1.38 : -3
        if (['firstimpression','firstimpressionz'].includes(id) && mon.activeMoveActions>0) score=-2
        if (id==='suckerpunch') score*=.78
      }
      push(cmd,score,{mega:!!evolve,guard:guards.has(id),loc,id})
      if (evolve && (req.active[1-i]?.canMegaEvo || req.active[1-i]?.canMegaEvoX || req.active[1-i]?.canMegaEvoY))
        push(cmd.slice(0,-evolve.length),score-.34,{guard:guards.has(id),loc,id})
    }
  }
  return actions
}
function command(b, side, rng, style, actor) {
  const choices=[0,1].map(i=>options(b,side,i,rng,style))
  let best=-Infinity,cmd
  const pairs=actor && !side.activeRequest.forceSwitch ? [] : null
  for (const x of choices[0]) for (const y of choices[1]) {
    if ((x.mega && y.mega) || (x.switch!=null && x.switch===y.switch)) continue
    if (actor?.legal && !actor.legal.has(x.cmd+', '+y.cmd)) continue
    const penalty=(x.guard && y.guard ? 2 : 0)+(x.id==='fakeout' && x.loc===y.loc && y.id==='fakeout'?2:0)
    const score=x.score+y.score-penalty
    if(pairs) pairs.push({x,y,penalty,score,cmd:x.cmd+', '+y.cmd})
    if (score>best) {best=score;cmd=x.cmd+', '+y.cmd}
  }
  if (pairs?.length) {
    // Remove failed setup before the actor's shortlist, preserving forced
    // commands such as a sole remaining move. Tailwind cannot refresh.
    const useful=pairs.filter(({x,y})=>[x,y].every((a,i)=>
      !(a.id==='tailwind' && side.sideConditions.tailwind) &&
      !(['fakeout','firstimpression'].includes(a.id) && side.active[i]?.activeMoveActions>0)))
    return policy.select(b,side,choices,useful.length ? useful : pairs,actor)
  }
  return cmd || 'default'
}
module.exports={command,stream,style,edge}
