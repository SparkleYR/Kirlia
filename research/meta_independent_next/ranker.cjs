'use strict';
// Pinned historical independent nomination heuristic, parameterized by the actual hypothetical native battle Dex. No policy training or stale owner.
const living=m=>m && !m.fainted && m.hp>0;
const guardMoves=new Set(['protect','detect','kingsshield','spikyshield','banefulbunker','silktrap'])
const firstMoves=new Set(['fakeout','firstimpression'])
const fraction=(p)=>p.hp/p.maxhp
const typeAgainst=(dex,type,mon)=>dex.getImmunity(type,mon)?2**dex.getEffectiveness(type,mon):0
function estimate(move,user,target,b,spread=false){
 let type=move.type,power=move.basePower||55
 if(move.flags.sound && user.ability==='liquidvoice')type='Water'
 if(type==='Normal' && user.ability==='aerilate'){type='Flying';power*=1.2}
 if(move.id==='weatherball' && ['sunnyday','raindance','sandstorm','snow'].includes(b.field.weather)){
   type={sunnyday:'Fire',raindance:'Water',sandstorm:'Rock',snow:'Ice'}[b.field.weather];power=100
 }
 if(['flashfire','wellbakedbody'].includes(target.ability)&&type==='Fire'||target.ability==='levitate'&&type==='Ground')return 0
 if(['waterabsorb','stormdrain','dryskin'].includes(target.ability)&&type==='Water')return 0
 const physical=move.category==='Physical'
 const attack=user.getStat(move.overrideOffensiveStat || (physical?'atk':'spa'),false,true)
 const defense=target.species.baseStats[physical?'def':'spd']+36
 const mod=b.field.weather==='sunnyday' ? (type==='Fire'?1.5:type==='Water'?.5:1) :
   b.field.weather==='raindance' ? (type==='Water'?1.5:type==='Fire'?.5:1):1
 return (2+.44*power*attack/defense)*typeAgainst(b.dex,type,target)*mod*(user.hasType(type)?1.5:1)*(spread?.75:1)/
   (target.species.baseStats.hp+93)
}
function pressure(b,foe,mon){
 // Only the opponent's visible types drive this heuristic.
 const mult=Math.max(...foe.getTypes().map(t=>typeAgainst(b.dex,t,mon)))
 return Math.min(1.28,(Math.max(foe.species.baseStats.atk,foe.species.baseStats.spa)+50)/350*mult)
}
function optionsFor(b,s,i,kind,a){
 const dex=b.dex
 const mon=s.active[i],req=s.activeRequest.active?.[i]
   if(!living(mon)||!req || mon.volatiles.commanding)return [{cmd:'pass',score:0}]
 const foes=s.foe.active.filter(living), opts=[]
 const need=foes.reduce((sum,f)=>sum+pressure(b,f,mon),0)
 const mean=foes.reduce((sum,f)=>sum+f.species.baseStats.spe+35,0)/foes.length
 const ahead=(x,y)=>b.field.pseudoWeather.trickroom ? x<y:x>y
 const risk=Math.min(1.25,need/Math.max(.28,fraction(mon)))
 const uses=reflexFor(kind)
 for(const [index,m] of req.moves.entries()){
   if(m.disabled || m.pp===0)continue
   const move=dex.moves.get(m.id)
   if(firstMoves.has(m.id)&&mon.activeMoveActions>0)continue
   if(m.id==='tailwind'&&s.sideConditions.tailwind)continue
   const targets=b.actions.targetTypeChoices(m.target)?[1,2,-1,-2].filter(k=>
     b.validTargetLoc(k,mon,m.target) && living((k>0?s.foe:s).active[Math.abs(k)-1]) &&
     (k>0||['adjacentAlly','adjacentAllyOrSelf'].includes(m.target))):[0]
   for(const loc of targets){
     const target=loc>0?s.foe.active[loc-1]:null
     const spread=['allAdjacent','allAdjacentFoes'].includes(m.target) && foes.length>1
     const hit=target?[target]:spread||!loc?foes:[]
     let score=.03, damage=0, priority=move.priority||0
     if(move.category!=='Status'){
       for(const f of hit){
         const hp=fraction(f)
         const frac=estimate(move,mon,f,b,spread)
         score+=Math.min(hp,frac)+(+ (frac>=hp && frac>0))*.65
         if(!ahead(mon.getStat('spe'),f.species.baseStats.spe+35) && priority<=0)score-=uses.risk*Math.min(risk,.9)*.26
         damage+=frac
       }
       score*=uses.attack*(move.accuracy===true?1:(move.accuracy||100)/100)
       if(move.id==='fakeout')score=target&&!target.hasType('Ghost')&&
         !['innerfocus','shielddust','armorTail'.toLowerCase()].includes(target.ability)?uses.fake:0
       if(move.selfSwitch)score+=uses.pivot*.45
       if(move.target==='allAdjacent'&&living(s.active[1-i]))score-=.8*estimate(move,mon,s.active[1-i],b,spread)
       if(move.recoil||move.self?.boosts)score-=uses.risk*.09
     }else if(guardMoves.has(move.id)){
       score=mon.volatiles.stall?-.24:uses.guard*risk*(living(s.active[1-i])?1:.26)
     }else if(move.id==='tailwind'){
       score=uses.wind*(!ahead(mon.getStat('spe'),mean) || s.pokemon.some(p=>living(p)&&p.getStat('spe')<mean)?1:.4)
     }else if(move.id==='trickroom'){
       score=b.field.pseudoWeather.trickroom?-.18:uses.wind*(mon.getStat('spe')<mean?.9:.2)
     }else if(move.heal){
       score=uses.guard*(1-fraction(mon))*1.4*(1-.4*Math.min(1,risk))
     }else if(move.id==='partingshot'&&s.pokemon.some(p=>living(p)&&!p.isActive)){
       score=uses.pivot*(.55+risk*.35)
     }else if(move.status&&target&&!target.status){
       score=uses.guard*(move.status==='slp'?.95:.55)
       if(['spore','sleeppowder'].includes(move.id)&&target.hasType('Grass'))score=-.1
     }else if(['wideguard','ragepowder','followme','helpinghand','reflect','lightscreen','auroraveil'].includes(move.id)){
       score=living(s.active[1-i])?.43*uses.guard:0
     }else if(move.boosts && Object.values(move.boosts).some(n=>n>0)){
       score=.65*uses.wind*Math.max(0,1-.6*risk)
     }
     const cmd='move '+(index+1)+(loc?' '+loc:'')
     opts.push({cmd,score,loc,damage,move:move.id,guard:guardMoves.has(move.id)})
     if(req.canMegaEvo)opts.push({cmd:cmd+' mega',score:score+.26,loc,damage,move:move.id,guard:guardMoves.has(move.id),mega:true})
   }
 }
 if(!req.trapped)for(const [j,sub] of s.pokemon.entries()){
   if(!living(sub)||sub.isActive)continue
   const incoming=foes.reduce((sum,f)=>sum+pressure(b,f,sub),0)
   const advantage=(need-incoming) + .2*(fraction(sub)-fraction(mon)) + (sub.ability==='intimidate'?.16:0)
   opts.push({cmd:'switch '+(j+1),score:uses.pivot*advantage-.29,switch:j})
 }
 return opts.length?opts:[{cmd:'move 1',score:0}]
}
const styles={
 heuristic:{risk:.8,attack:1,guard:.4,wind:.86,pivot:.65,fake:.91},
 aggressive:{risk:.25,attack:1.28,guard:.11,wind:.49,pivot:.28,fake:1.01},
 defensive:{risk:1,attack:.94,guard:.7,wind:.93,pivot:1.03,fake:.94}}
const reflexFor=kind=>styles[kind]||styles.heuristic
function rankPairs(b,s,kind,a){
 const list=[]
 for(const x of optionsFor(b,s,0,kind,a))for(const y of optionsFor(b,s,1,kind,a)){
   if(x.mega&&y.mega || x.switch!=null&&x.switch===y.switch)continue
   let score=x.score+y.score
   if(x.loc>0&&x.loc===y.loc){
     const f=s.foe.active[x.loc-1]
     if(x.move==='fakeout'&&y.move==='fakeout')score-=1.2
     else if(x.move!=='fakeout'&&y.move!=='fakeout'&&x.damage>0&&y.damage>0)
       score+=Math.min(.59,Math.max(0,x.damage+y.damage-fraction(f)))*((Math.max(x.damage,y.damage)<fraction(f))?1.55:-.8)
   }
   if(x.guard&&y.guard)score-=1.1
   if(x.move==='fakeout'&&y.move==='tailwind'||y.move==='fakeout'&&x.move==='tailwind')score+=.19
   list.push({choice:x.cmd+', '+y.cmd,score})
 }
 return list.sort((x,y)=>y.score-x.score || x.choice.localeCompare(y.choice))
}

module.exports={rankPairs};
