// Joint-action actor for the M-D simulator. No hidden opposing commands.
'use strict'
const names = [
  'heuristic','noisy','attack','priority','spread','power','accuracy_cost','stab','high_damage','finish',
  'zero_damage','first_hit','faster_target','low_target','high_target','sun','rain','terrain','friendly_fire',
  'fake_out','fake_fast','fake_blocked','guard','guard_danger','guard_low','switch','switch_danger',
  'switch_intimidate','pivot','tailwind','wind_early','trick_room','redirection','wide_guard','status','setup',
  'speed_drop','recoil','stat_cost','mega','both_attack','focus','fake_combo','fake_overlap','double_fake',
  'pair_guard','setup_cover','spread_focus','priority_finish','late_guard','late_attack','blind_attack',
  'switch_resist','waste_boost','damage_debuff','tailwind_stall','threatened_target','speed_control'
]
const K=12
const live=m=>m && m.hp>0 && !m.fainted
const ratio=m=>m.hp/m.maxhp
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
function dot(a,b) {
  let x=0
  for(let i=0;i<a.length;i++) x+=a[i]*b[i]
  return x
}
function initial() {
  return {version:2,format:'gen9championsvgc2026regmd',features:names,k:K,
    weights:names.map(name=>name==='heuristic'?2.7:name==='noisy'?.8:0)}
}
function validate(p) {
  if(p.version!==2 || p.format!==initial().format || p.k!==K ||
      JSON.stringify(p.features)!==JSON.stringify(names) || p.weights.length!==names.length ||
      !p.weights.every(Number.isFinite)) throw Error('Incompatible actor')
  return p
}
function effectiveSpeed(p,own) {
  // The simulator already applies status, item, ability and Tailwind to our own stat.
  if (own) return p.getStat('spe')
  const n=p.boosts.spe
  return (p.species.baseStats.spe+35)*(n<0?2/(2-n):(2+n)/2)*
    (p.side.sideConditions.tailwind?2:1)*(p.status==='par'?.5:1)
}
function describe(b,side,slot,options) {
  const m=side.active[slot]
  const enemies=side.foe.active.filter(live)
  const room=!!b.field.pseudoWeather.trickroom
  const ahead=f=>(effectiveSpeed(m,true)>effectiveSpeed(f,false))!==room
  const danger=p=>Math.max(0,...enemies.map(f=>Math.max(...f.getTypes().map(t=>b.dex.getImmunity(t,p)?2**b.dex.getEffectiveness(t,p):0))))
  const threat=live(m)?danger(m):0
  const late=side.pokemonLeft<=2
  for(const a of options) {
    const v=Object.create(null)
    const switching=a.switch!=null
    const f=a.loc>0?side.foe.active[a.loc-1]:null
    v.heuristic=clamp(a.base??a.score,-3,3)
    v.noisy=a.score-(a.base??a.score)
    if(switching) {
      const sub=side.pokemon[a.switch]
      v.switch=1
      v.switch_danger=threat/2
      v.switch_intimidate=Number(sub.hasAbility('intimidate'))
      v.switch_resist=clamp((threat-danger(sub))/2,-1,1)
    }
    if(a.id) {
      const move=b.dex.moves.get(a.id)
      const fast=f && ahead(f)
      const fake=a.id==='fakeout'
      const attack=move.category!=='Status'
      a.attack=attack
      a.spread=attack && !f && enemies.length>1
      a.setup=['tailwind','trickroom','calmmind','nastyplot','dragondance','swordsdance','quiverdance'].includes(a.id)
      v.mega=Number(a.mega)
      if(a.guard) {
        v.guard=1
        v.guard_danger=threat/2
        v.guard_low=1-ratio(m)
        v.late_guard=Number(late)
        v.tailwind_stall=Number(!!side.foe.sideConditions.tailwind)
      }
      if(!attack) {
        v.tailwind=Number(a.id==='tailwind')
        v.wind_early=v.tailwind*Number(b.turn<=2)
        v.trick_room=Number(a.id==='trickroom')
        v.redirection=Number(['ragepowder','followme'].includes(a.id))
        v.wide_guard=Number(a.id==='wideguard')
        v.status=Number(!!move.status)
        v.setup=Number(a.setup && !v.trick_room && !v.tailwind)
        v.waste_boost=Number(a.setup && (late || (v.tailwind && side.sideConditions.tailwind)))
      } else {
        v.attack=1
        v.late_attack=Number(late)
        v.priority=Number(move.priority>0 && !fake)
        v.spread=Number(a.spread)
        v.power=clamp(move.basePower/120)
        v.accuracy_cost=move.accuracy===true?0:1-move.accuracy/100
        v.stab=Number(m.hasType(move.type))
        v.high_damage=clamp(a.base/2)
        v.finish=Number(!fake && !!f && a.base>=.7*ratio(f)+.65)
        v.zero_damage=Number(a.base<=.02)
        v.first_hit=Number(!!fast)
        v.faster_target=Number(!!f && !fast)
        v.low_target=f?1-ratio(f):0
        v.high_target=f?ratio(f):0
        v.sun=b.field.weather==='sunnyday'?Number(move.type==='Fire')-Number(move.type==='Water'):0
        v.rain=b.field.weather==='raindance'?Number(move.type==='Water')-Number(move.type==='Fire'):0
        v.terrain=Number(b.field.terrain==='grassyterrain' && move.type==='Grass')
        v.friendly_fire=Number(move.target==='allAdjacent' && live(side.active[1-slot]))
        v.fake_out=Number(fake)
        v.fake_fast=Number(fake && f && !fast)
        v.fake_blocked=Number(fake && f && (f.hasType('Ghost') || (b.field.terrain==='psychicterrain' && f.isGrounded())))
        v.speed_drop=Number(['icywind','electroweb','rocktomb'].includes(a.id))
        v.recoil=Number(!!move.recoil)
        v.stat_cost=Number(!!move.self?.boosts && Object.values(move.self.boosts).some(n=>n<0))
        v.priority_finish=v.priority*v.low_target
        v.blind_attack=Number(move.accuracy!==true && move.accuracy<=75)
        v.damage_debuff=clamp(-m.boosts[move.category==='Physical'?'atk':'spa']/2)
        v.threatened_target=f?Math.max(0,...f.getTypes().map(t=>b.dex.getEffectiveness(t,m))):0
        v.speed_control=Number(!!side.sideConditions.tailwind)
      }
      v.pivot=Number(!!move.selfSwitch)
    }
    a.vec=names.map(n=>v[n]||0)
  }
}
function vector(x,y,penalty) {
  const v=x.vec.map((a,i)=>a+y.vec[i])
  v[0]-=penalty
  const same=!!(x.loc>0 && x.loc===y.loc)
  const fake=x.id==='fakeout'||y.id==='fakeout'
  const both=!!(x.attack && y.attack)
  const interaction=[both,same&&both,fake&&both&&!same,fake&&same,x.id==='fakeout'&&y.id==='fakeout',
    x.guard&&y.guard,(x.setup||y.setup)&&fake,both&&(x.spread||y.spread)]
  for(let j=0;j<interaction.length;j++) v[40+j]=Number(!!interaction[j])
  return v
}
function select(b,side,choices,pairs,actor) {
  // Keep the shortlist fixed with respect to learned weights for on-policy ratios.
  for(let i=0;i<2;i++) describe(b,side,i,choices[i])
  pairs.sort((a,b)=>b.score-a.score)
  const list=pairs.slice(0,K)
  const feats=list.map(a=>vector(a.x,a.y,a.penalty))
  const logits=feats.map(v=>dot(actor.policy.weights,v))
  const peak=Math.max(...logits)
  const exp=logits.map(z=>Math.exp(z-peak))
  const sum=exp.reduce((s,x)=>s+x,0)
  if(actor.onScores) actor.onScores(list.map((pair,i)=>({cmd:pair.cmd,weight:exp[i]/sum})))
  let chosen=logits.indexOf(peak)
  if(actor.sample) {
    let r=actor.rnd()*sum
    for(let i=0;i<exp.length;i++) if((r-=exp[i])<=0) {chosen=i;break}
  }
  if(actor.trace && list.length>1) {
    // Binary float rows avoid shipping a full JSON feature tree for every turn.
    const values=new Float32Array(K*names.length)
    feats.forEach((v,i)=>values.set(v,i*names.length))
    actor.trace.push([b.turn,chosen,list.length,Math.log(exp[chosen]/sum),Buffer.from(values.buffer).toString('base64')])
  }
  actor.decisions++
  if(chosen!==0) actor.changed++
  return list[chosen].cmd
}
module.exports={initial,validate,select,effectiveSpeed}
