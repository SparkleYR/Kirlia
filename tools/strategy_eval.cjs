'use strict'
// Offline evaluation only. Fresh Showdown instances and separate RNG streams.
const fs=require('node:fs'),path=require('node:path')
const D='out/strategy-1221/'
const origin='../src/python/kirlia/simulator/'
const {Simulator}=require(origin+'bridge.cjs')
const md='gen9championsvgc2026regmd'
const owner=new Simulator('out/engine/md/upstream',md),sim=owner.sim,dex=sim.Dex.mod('champions')
const {stream,style,command}=require(origin+'md_actions.cjs')
const frozen=require('../src/python/kirlia/resources/md-manual-actor.json')
const preview=require(origin+'md_preview.cjs'),weights=require('../src/python/kirlia/resources/md-preview.json')
const {createPosition,analyzeLive,value}=require(origin+'live-model.cjs')
const manual=require(origin+'manual-policy.cjs')
const ours=sim.Teams.import(require('../src/python/kirlia/resources/md-practice.json').paste)
function mon(species,ability,item,moves,physical=false,nature,bulk=false){
 const evs={hp:bulk?32:2,spe:bulk?2:32,[physical?'atk':'spa']:32}
 return {species,ability,item,moves:moves.split(' '),nature:nature || (physical?'Adamant':'Modest'),evs,level:50}
}
// Locked reconstruction solely for reproducing the disputed control.
function foe(idx){
 return [
 mon('Heatran','Flash Fire','Life Orb','earthpower protect flashcannon heatwave',false,idx===2?'Timid':'Modest',idx===1),
 mon('Charizard','Blaze','Charizardite Y','ancientpower weatherball protect heatwave',false,idx===1?'Timid':'Modest',idx===2),
 mon('Baxcalibur','Thermal Exchange','Sitrus Berry','highhorsepower glaiverush iceshard protect',true,idx===2?'Jolly':'Adamant',idx===1),
 mon('Rillaboom','Grassy Surge','Assault Vest','fakeout woodhammer grassyglide highhorsepower',true,'Adamant',true),
 mon('Whimsicott','Prankster','Focus Sash','tailwind moonblast encore protect'),
 mon('Sneasler','Unburden','White Herb','fakeout protect closecombat direclaw',true)
 ]}
function valid(team){
 const verdict=owner.team(team)
 if(!verdict.valid)throw Error(verdict.problems)
 return team
}
;[ours,foe(0),foe(1),foe(2)].forEach(valid)
const living=m=>m && !m.fainted && m.hp>0
function seat(seed,i,kind){
 const r=stream(seed*379+(i?7632:43215))
 return {r,style:style(r),kind,actor:{policy:frozen,sample:false,decisions:0,changed:0}}
}
function getcmd(b,s,a){
 if(!s.requestState)return null
 if(a.kind==='actor'||s.requestState==='switch')return command(b,s,a.r,a.style,a.actor)
 return independent(b,s,a)
}
function step(b,pair){
 const pending=b.sides.map(s=>!!s.requestState)
 for(let i=0;i<2;i++)if(pending[i] && !b.choose(b.sides[i].id,pair[i]))throw Error(b.sides[i].choice.error+' '+pair[i])
}
function label(s,c){
 if(!c)return '-'
 return c.split(', ').map((x,i)=>x.replace(/^move (\d+)/,(_,k)=>s.activeRequest.active?.[i]?.moves[+k-1]?.id||x)).join(';')
}
function game(teams,orders,policies,seed,swap,mode=''){
 let seats=teams.map((team,i)=>({name:i?'B':'A',team:structuredClone(team),a:seat(seed,i,policies[i]),order:orders[i]}))
 if(swap)seats.reverse()
 const b=new sim.Battle({formatid:md,seed:[601,seed+715,201,1451*seed%65536],send(){},p1:seats[0],p2:seats[1]})
 try{
 const order=seats.map((x,i)=>x.order==='auto'?preview.choose(preview.encode(b.dex,b.sides[i].pokemon,b.sides[1-i].pokemon.map(m=>m.species)),weights).order:x.order)
 step(b,order.map(x=>'team '+x))
 const first=[],stats=seats.map(()=>({turns:0,guard:0,pivot:0,wind:0,spread:0}))
 let material
 for(let j=0;!b.ended&&j<100;j++){
 const pair=b.sides.map((s,i)=>getcmd(b,s,seats[i].a))
 if(b.requestState==='move'){
 const tags=b.sides.map((s,i)=>label(s,pair[i]))
 if(!j)first.push(...tags)
 for(let i=0;i<2;i++){
 const t=stats[i];t.turns++
 for(const k of ['guard','pivot','wind','spread'])t[k]+=+({guard:/protect|detect/,pivot:/switch |partingshot|uturn|voltswitch/,wind:/tailwind/,spread:/heatwave|hypervoice|earthquake|rockslide/}[k].test(tags[i]))
 }}
 step(b,pair)
 if(!j)material=b.sides.map(s=>s.pokemon.filter(living).length)
 }
 if(!b.ended)throw Error('censored')
 if(swap){first.reverse();stats.reverse();order.reverse();material.reverse()}
 return {score:b.winner==='A'?1:b.winner==='B'?0:.5,turn:b.turn,first,stats,order,material}
 } finally {b.destroy()}
}
function record(tag,options,teams,orders,policies,seeds){
 for(let seed of seeds)for(let swap of [false,true]){
 const data={tag,...options,policies,seed,swap}
 try{Object.assign(data,game(teams,orders,policies,seed,swap))}
 catch(e){data.error=e.stack?.split('\n').slice(0,5).join('\n')||e.message}
 process.stdout.write(JSON.stringify(data)+'\n')
 }}
const range=(n,start=1)=>Array.from({length:n},(_,i)=>i+start)
const guardMoves=new Set(['protect','detect','kingsshield','spikyshield','banefulbunker','silktrap'])
const firstMoves=new Set(['fakeout','firstimpression'])
const fraction=(p)=>p.hp/p.maxhp
const typeAgainst=(type,mon)=>dex.getImmunity(type,mon)?2**dex.getEffectiveness(type,mon):0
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
 return (2+.44*power*attack/defense)*typeAgainst(type,target)*mod*(user.hasType(type)?1.5:1)*(spread?.75:1)/
   (target.species.baseStats.hp+93)
}
function pressure(b,foe,mon){
 // Only the opponent's visible types drive this heuristic.
 const mult=Math.max(...foe.getTypes().map(t=>typeAgainst(t,mon)))
 return Math.min(1.28,(Math.max(foe.species.baseStats.atk,foe.species.baseStats.spa)+50)/350*mult)
}
function optionsFor(b,s,i,kind,a){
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
function independent(b,s,a){
 if(a.kind==='imitator'){
   const choices=rankPairs(b,s,'heuristic',a)
   const model=learnedModel()
   const ranked=choices.map(x=>({choice:x.choice,score:x.score*.8+actionScore(model,b,s,x.choice)}))
   return ranked.sort((x,y)=>y.score-x.score)[0]?.choice||'default'
 }
 if(a.kind==='search'){
   const side=s.n
   const legal=new Set(owner.legal(b,side)), foeLegal=new Set(owner.legal(b,1-side))
   const rows=[...new Set(['heuristic','aggressive','defensive'].flatMap(k=>rankPairs(b,s,k,a).filter(r=>legal.has(r.choice)).slice(0,3).map(r=>r.choice)))].slice(0,7)
   const columns=[...new Set(['aggressive','defensive','heuristic'].flatMap(k=>rankPairs(b,s.foe,k,a).filter(r=>foeLegal.has(r.choice)).slice(0,2).map(r=>r.choice)))].slice(0,5)
   if(!rows.length || !columns.length)return [...legal][0]||'default'
   const root=owner.clone(b)
   try{
     let best={score:-Infinity}
     for(const choice of rows){
       const utilities=columns.map(reply=>{
         root.prng=new sim.PRNG([101,827,b.turn,513])
         const work=owner.advanceBattle(root,side?[reply,choice]:[choice,reply])
         try{return value(work,{own:true,opponent:true})*(side?-1:1)}finally{work.destroy()}
       })
       const score=.6*utilities.reduce((x,y)=>x+y)/utilities.length+.4*Math.min(...utilities)
       if(score>best.score)best={choice,score}
     }
     return best.choice
   } finally {root.destroy()}
 }
 if(a.kind==='combined'||a.kind==='search-only')return liveChoice(b,s,a.kind)
 return rankPairs(b,s,a.kind,a)[0]?.choice||'default'
}
const replayFiles=(directory)=>fs.readdirSync(directory).filter(x=>x.endsWith('.json')).map(x=>path.join(directory,x))
const timestamp=Date.parse('2026-12-20T00:00:00Z')/1000
let imitator
function learnedModel(){
 if(imitator)return imitator
 const counts={},species={},total={},seen=new Set()
 let games=0,actions=0
 const directory=fs.existsSync(D+'imitation')?D+'imitation':'out/engine/md/full-games/replays'
 for(const file of replayFiles(directory)){
   const g=JSON.parse(fs.readFileSync(file))
   if(g.uploadtime>=timestamp||seen.has(g.id)||!g.log.includes('\n|win|'))continue
   seen.add(g.id)
   const active={}
   let turn=0
   for(const l of g.log.split('\n')){
     const [,kind,subject,arg]=l.split('|')
     if(kind==='turn'){turn=+subject;continue}
     if(!subject)continue
     if(['switch','drag','replace','detailschange','-formechange'].includes(kind)){
       active[subject.slice(0,3)]=sim.toID(arg.split(',')[0]);continue
     }
     if(kind==='faint'){delete active[subject.slice(0,3)];continue}
     if(kind==='move' && turn && !l.includes('[from]')){
       const mon=active[subject.slice(0,3)],move=sim.toID(arg)
       if(!mon||!move)continue
       const phase=Math.min(turn,3),id=mon+':'+move
       counts[id+':'+phase]=(counts[id+':'+phase]||0)+1
       species[mon]=(species[mon]||0)+1;total[id]=(total[id]||0)+1
       actions++
     }
   }
   games++
 }
 console.error('Independent replay imitation training sample',games,'games',actions,'executions')
 return imitator={counts,species,total,games,actions}
}
function actionScore(model,b,s,c){
 return c.split(', ').reduce((score,part,i)=>{
   const hit=/^move (\d+)/.exec(part),m=s.active[i]
   if(!hit||!living(m))return score
   const move=s.activeRequest.active?.[i]?.moves[+hit[1]-1]?.id
   const species=m.baseSpecies.baseSpecies?sim.toID(m.baseSpecies.baseSpecies):m.species.id
   const id=species+':'+move,n=model.species[species]||0
   if(!n)return score
   const weighted=(model.total[id]||0)+1.5*(model.counts[id+':'+Math.min(b.turn,3)]||0)
   return score+.53*Math.log(1+10*weighted/(n+9))
 },0)
}

// Evaluate the production live search with its exact source. In the ablation
// only the installed actor's availability is overridden in a private module.
const livePath=require.resolve(origin+'live-model.cjs')
const loadWithoutActor=()=>{
 const source=fs.readFileSync(livePath,'utf8')
 const expected='const info = manual.status(owner);'
 if(!source.includes(expected))throw Error('Update the offline ablation shim for this engine revision')
 const copyModule={exports:{}}
 new Function('require','module',source.replace(expected,'const info = {ready:false,reason:"Ablation"};'))(
   require('node:module').createRequire(livePath),copyModule)
 return copyModule.exports.analyzeLive
}
const withoutActor=loadWithoutActor()
const engineType=m=>({species:m.species.id,ability:m.ability,item:m.item,nature:m.set.nature,evs:m.set.evs,
 moves:m.moveSlots.map(slot=>slot.id),move_pp:Object.fromEntries(m.moveSlots.map(slot=>[slot.id,slot.pp])),move_weights:{}})
function snapshot(b,side){
 const scenario={use_actor:true,known_four:{own:true,opponent:true},bench:{},allow_mega:{}}
 const ledger={turn:b.turn,field:{},sides:{},pokemon:{}}
 function duration(e,id){
   return {id,...(e?.duration>0?{remaining:[e.duration,e.duration]}:{})}
 }
 for(const [key,team] of [['own',b.sides[side]],['opponent',b.sides[1-side]]]){
   scenario[key]=team.active.filter(living).map(engineType)
   scenario.bench[key]=team.pokemon.filter(m=>living(m)&&!m.isActive).map(engineType)
   scenario.allow_mega[key]=!team.pokemon.some(m=>m.species.isMega)
   ledger.sides[key]=Object.fromEntries(Object.entries(team.sideConditions).map(([id,e])=>[id,duration(e,id)]))
   ledger.pokemon[key]=Object.fromEntries(team.pokemon.map(m=>{
     const info={hp:fraction(m),fainted:m.fainted,was_active:m.isActive||m.activeTurns>0,
       status:m.status||null,boosts:m.boosts,active_turns:m.activeMoveActions,item_active:!!m.item,
       last_move:m.lastMove?.id,volatiles:Object.fromEntries(Object.keys(m.volatiles).map(x=>[x,{}]))}
     if(m.volatiles.stall){info.protected_turn=b.turn-1;info.protect_chain=Math.round(Math.log(m.volatiles.stall.counter)/Math.log(3))}
     if(m.volatiles.unburden)info.volatiles.itemlost={}
     return [m.species.id,info]
   }))
 }
 if(b.field.weather)ledger.field.weather=duration(b.field.weatherState,b.field.weather)
 if(b.field.terrain)ledger.field.terrain=duration(b.field.terrainState,b.field.terrain)
 if(b.field.pseudoWeather.trickroom)ledger.field.trickroom=duration(b.field.pseudoWeather.trickroom,'trickroom')
 return {scenario,ledger}
}
function realCommand(s,details){
 const parts=s.active.map(()=> 'pass')
 for(const action of details){
   const i=s.active.findIndex(m=>living(m)&&m.species.id===action.actor)
   if(i<0)return null
   if(action.kind==='switch')parts[i]='switch '+(s.pokemon.findIndex(m=>living(m)&&m.species.id===action.switch_to)+1)
   else{
     const move=s.activeRequest.active?.[i]?.moves.findIndex(m=>m.id===action.move)
     const team=action.target_side==='ally'?s:s.foe
     const loc=action.target?team.active.findIndex(m=>living(m)&&m.species.id===action.target)+1:0
     if(move==null||move<0||action.target&&!loc)return null
     parts[i]='move '+(move+1)+(loc?' '+loc*(action.target_side==='ally'?-1:1):'')+(action.mega?' '+action.mega:'')
   }
 }
 return parts.join(', ')
}
function liveChoice(b,s,kind){
 const {scenario,ledger}=snapshot(b,s.n)
 const run=kind==='combined'?analyzeLive:withoutActor
 const result=run(owner,{scenarios:[scenario],ledger,depth:2})
 const top=result.recommendations[0]
 const choice=top && realCommand(s,top.actions)
 if(!choice || !owner.legal(b,s.n).includes(choice))throw Error('Live adapter could not map a legal command')
 return choice
}
function topTeams(){
 const index=JSON.parse(fs.readFileSync(D+'limitless/all.json'))
 const dir=D+'limitless/raw/'
 const seen=new Set(),pool=[]
 for(const uid of fs.readdirSync(dir)){
   const event=index.find(r=>r.id===uid)
   const rows=JSON.parse(fs.readFileSync(dir+uid+'/standings.json')).filter(r=>r.placing&&r.placing<=12&&r.decklist?.length===6)
   for(const r of rows.sort((x,y)=>x.placing-y.placing)){
     const key=r.decklist.map(m=>sim.toID(m.id)).sort().join(',')
     if(seen.has(key)||pool.filter(m=>m.uid===uid).length>=3)continue
     const team=r.decklist.map(m=>({species:dex.species.get(m.id).name,ability:dex.abilities.get(m.ability).name,
       item:dex.items.get(m.item).name,nature:dex.natures.get(m.nature).name,moves:m.attacks.map(x=>dex.moves.get(x).name),evs:{},level:50}))
     try{valid(team)}catch{continue}
     seen.add(key);pool.push({uid,event:event.name,place:r.placing,team})
   }
 }
 if(pool.length<6)throw Error('Insufficient top teams')
 return pool
}
function setSP(team,build){
 return team.map(m=>{
   const spec=dex.species.get(m.species),off=spec.baseStats.atk>=spec.baseStats.spa?'atk':'spa'
   const boost=dex.natures.get(m.nature)
   const use=boost.plus==='atk'||boost.plus==='spa'?boost.plus:off
   const attacks=m.moves.filter(k=>dex.moves.get(k).category!=='Status').length
   const slow=boost.minus==='spe'||m.moves.some(k=>sim.toID(k)==='trickroom')
   const evs=build==='fast'&&!slow&&attacks>1?{hp:2,[use]:32,spe:32}:
     attacks>1?{hp:32,[use]:32,spd:2}:{hp:32,def:17,spd:17}
   return {...m,evs}
 })
}
// Portable full-game control. Published sheets are packaged priors, NOT a
// hidden test set. Select without reference to outcomes and keep team RNGs
// attached to each team across the paired seat swap.
if(process.argv[2]==='packed-panel'){
 const {gunzipSync}=require('node:zlib')
 const data=JSON.parse(gunzipSync(fs.readFileSync(path.join(__dirname,'../src/python/kirlia/resources/md-opponent-evidence.json.gz'))))
 const used=new Set()
 for(const [i,marker] of ['trickroom','drizzle','swordsdance'].entries()){
   const ix=data.top_sheets.findIndex((team,k)=>!used.has(k)&&team.some(row=>row.slice(1).includes(marker)))
   if(ix<0)throw Error('Missing roster for '+marker)
   used.add(ix)
   const team=data.top_sheets[ix].map(([species,ability,item,nature,...moves])=>({species,ability,item,nature:dex.natures.get(nature).name,moves,level:50}))
   for(const policy of ['heuristic','aggressive','defensive','search']){
     const build=i%2?'bulky':'fast', orderB=i%2?'3456':'auto'
     record('packed-panel',{ix,marker,build},[ours,valid(setSP(team,build))],['auto',orderB],
       ['actor',policy],range(policy==='search'?1:4,41500+i*33))
   }
 }
}
if(process.argv[2]==='control'){
 for(const order of ['1645','1642','2615'])for(let build=0;build<3;build++)
 record('replica',{build,orderA:order},[ours,foe(build)],[order,'1234'],['actor','actor'],range(80))
 for(let build=0;build<3;build++){
 const mirror=foe(build)
 record('mirror',{build},[mirror,mirror],['1234','1234'],['actor','actor'],range(40))
 const rev=mirror.map(m=>({...m,moves:m.moves.slice().reverse()}))
 record('permuted',{build},[ours,rev],['1645','1234'],['actor','actor'],range(80))
 }
}
if(process.argv[2]==='panel'){
 const pool=topTeams()
 const shard=Number(process.argv[3]||0)
 for(const [i,r] of pool.entries()){
  if(i%3!==shard)continue
  console.error(i,r.event,r.place,r.team.map(m=>m.species).join('/'))
  for(const kind of ['heuristic','aggressive','defensive','imitator','actor','search'])
  for(const build of ['fast','bulky']){
   const orderB=build==='fast'?'auto':'3456'
   record('tournament',{i,uid:r.uid,place:r.place,build,orderB},[ours,setSP(r.team,build)],['auto',orderB],['actor',kind],
     range(kind==='search'?3:10,57000+i*80))
  }
 }
}
if(process.argv[2]==='ablation'){
 const pool=topTeams(),i=Number(process.argv[3]||0),r=pool[i]
 const build=i%2?'bulky':'fast',orderB=i%2?'3456':'auto'
 for(const p of ['actor','search-only','combined'])for(const opp of ['defensive','search'])
   record('ablation',{i,uid:r.uid,place:r.place,build,orderB},[ours,setSP(r.team,build)],['auto',orderB],[p,opp],
     range(1,56210+i))
}
if(process.argv[2]==='diagnose'){
 for(const kind of ['search','combined','search-only'])
   record('diagnose',{},[ours,foe(2)],['1645','6245'],['actor',kind],[57507])
}
if(process.argv[2]==='mechanics')require('./strategy_mechanics.cjs').check(owner,createPosition,name=>console.log('PASS '+name))
function heldout(shard){
 const {testingPositions}=require('./strategy_positions.cjs')
 const selection=testingPositions(D,sim,setSP)
 console.error('Candidate replays',selection.candidates,'one per opponent pair',selection.unique.length)
 const games=selection.unique.slice(0,24)
 for(const [i,g] of games.entries()){
   if(i%4!==shard)continue
   // Fixed perspective by game index. Keep one early and one middle decision.
   const index=i%2,side=index?'p2':'p1'
   for(const t of [g.positions[0],g.positions.find(x=>x.turn>=3)].filter(Boolean)){
     const scenarios=[],ledgers=[]
     for(const world of t.worlds){
       const [a,b]=index?[world.b,world.a]:[world.a,world.b]
       const [sa,sb]=index?[world.conditions[1],world.conditions[0]]:world.conditions
       scenarios.push({own:a.active,opponent:b.active,bench:{own:a.bench,opponent:b.bench},
         allow_mega:{own:!a.spent,opponent:!b.spent},known_four:{own:a.known,opponent:b.known},use_actor:true})
       ledgers.push({pokemon:{own:a.ledger,opponent:b.ledger},sides:{own:sa,opponent:sb},field:world.field,turn:t.turn})
     }
     const ledger=ledgers[0],first=scenarios[0]
     const labels=t.labels[side]
     const data={id:g.id,turn:t.turn,index,labels,hasBench:Boolean(first.bench.own.length),hasWind:Boolean(ledger.sides.own.tailwind),
       hasOpposingBench:Boolean(first.bench.opponent.length)}
     try{
       const battle=createPosition(owner,first,ledger)
       try{
         const legal=new Set(owner.legal(battle,0))
         const prior=manual.actionWeights(owner,battle,[...legal],ledger)
         const [cmd]=[...prior.entries()].sort((x,y)=>y[1]-x[1])[0]
         const candidates={
           actor:cmd,
           'search-only':withoutActor(owner,{scenarios,ledger}).recommendations[0]?.choice,
           combined:analyzeLive(owner,{scenarios,ledger}).recommendations[0]?.choice
         }
         data.variants={}
         for(const [policy,choice] of Object.entries(candidates)){
           if(!legal.has(choice))throw Error('No common legal output for '+policy)
           const parts=label(battle.p1,choice).split(';')
           const predicted=Object.fromEntries(parts.map((part,j)=>{
             const [move,target]=part.split(' ')
             return [battle.p1.active[j].species.id,move==='switch'?'switch:'+battle.p1.pokemon[+target-1].species.id:move]
           }))
           const actual=Object.entries(labels).filter(([m])=>Object.hasOwn(predicted,m))
           data.variants[policy]={predicted,n:actual.length,matched:actual.filter(([m,a])=>a===predicted[m]).length}
         }
       }finally{battle.destroy()}
     }catch(e){data.error=e.stack?.split('\n').slice(0,5).join('\n')||e.message}
     process.stdout.write(JSON.stringify(data)+'\n')
   }
 }
}
if(process.argv[2]==='heldout')heldout(Number(process.argv[3]||0))
function continueFrom(root,choice,reply,seed,opposite='defensive'){
 const b=owner.clone(root)
 try{
   b.prng=new sim.PRNG([541,1681,seed%65535,(3137*seed)%65535])
   const current=value(b,{own:true,opponent:true})
   const before=b.p1.pokemon.filter(living).length
   step(b,[choice,reply])
   const immediate=value(b,{own:true,opponent:true})-current
   const material=b.p1.pokemon.filter(living).length-before
   const start=b.turn
   const agents=[seat(seed,0,'heuristic'),seat(seed,1,opposite)]
   for(let k=0;k<100&&!b.ended;k++)step(b,b.sides.map((s,i)=>getcmd(b,s,agents[i])))
   const win=b.winner===b.p1.name?1:b.winner===b.p2.name?0:null
   return {immediate,material,win,turns:b.turn-start}
 }finally{b.destroy()}
}
function strategic(){
 const selected=topTeams(), out=[]
 for(const i of [0,3,5,7]){
  const entry=selected[i],team=setSP(entry.team,'fast')
  const orderB='1234'
  const b=new sim.Battle({formatid:md,seed:[123,827,441,513],send(){},
    p1:{name:'A',team:structuredClone(ours)},p2:{name:'B',team:structuredClone(team)}})
  try{
   step(b,['team 3451','team '+orderB])
   const {scenario,ledger}=snapshot(b,0)
   const [own0,own1]=scenario.own.map(x=>x.species)
   const [opp0,opp1]=scenario.opponent.map(x=>x.species)
   const oldRes=scenario.bench.own.map(x=>x.species)
   const weakened=structuredClone(ledger)
   weakened.turn=4
   weakened.pokemon.own[own0].hp=.30
   weakened.pokemon.own[own0].active_turns=2
   weakened.pokemon.own[own1].active_turns=2
   for(const m of scenario.opponent)weakened.pokemon.opponent[m.species].active_turns=2
   const base={...structuredClone(weakened),sides:{own:{tailwind:{id:'tailwind',remaining:[1,1]}},opponent:{}}}
   const long=structuredClone(base)
   long.sides.own.tailwind.remaining=[3,3]
   const change=structuredClone(scenario)
   change.bench.own[0]=engineType({species:dex.species.get(ours[1].species),ability:sim.toID(ours[1].ability),item:sim.toID(ours[1].item),
     set:ours[1],moveSlots:ours[1].moves.map(m=>({id:sim.toID(m)}))})
   const choices=[['wind1',scenario,base],['wind3',scenario,long],['incineroar',change,base]]
   for(const [caseName,world,state] of choices){
    const r=analyzeLive(owner,{scenarios:[world],ledger:state,depth:2})
    const root=createPosition(owner,world,state)
    try{
     const foeLegal=new Set(owner.legal(root,1))
     const replies=[...new Set(['heuristic','aggressive','defensive'].map(k=>rankPairs(root,root.p2,k).find(x=>foeLegal.has(x.choice))?.choice))].filter(Boolean)
     const data={i,case:caseName,event:entry.event,place:entry.place,own:[own0,own1],foe:[opp0,opp1],reserves:world.bench.own.map(x=>x.species),replies,recs:[]}
     const available=owner.legal(root,0)
     for(const row of r.recommendations){
       if(!available.includes(row.choice))throw Error('Strategic probe returned illegal choice')
       const runs=[]
       for(let seed=66100;seed<66105;seed++)for(const reply of replies)runs.push(continueFrom(root,row.choice,reply,seed))
       data.recs.push({choice:label(root.p1,row.choice),score:row.score,tacticalScore:row.mean,policyWin:runs.filter(x=>x.win===1).length,
        policyLoss:runs.filter(x=>x.win===0).length,unresolved:runs.filter(x=>x.win===null).length,turnDelta:runs.reduce((x,a)=>x+a.immediate,0)/runs.length,
        ownLost:runs.filter(x=>x.material<0).length,
        preservation:row.preservation?.counter})
     }
     console.log(JSON.stringify(data))
    } finally{root.destroy()}
   }
  }finally{b.destroy()}
 }
}
if(process.argv[2]==='strategic')strategic()
if(process.argv[2]==='preservation'){
 const from=(species,ability,moves)=>({species,ability,moves:moves.split(' '),evs:{}})
 const board={own:[from('heatran','flashfire','heatwave protect'),from('primarina','liquidvoice','moonblast protect')],
   opponent:[from('incineroar','intimidate','fakeout flareblitz'),from('sinistcha','hospitality','matchagotcha ragepowder')],
   bench:{own:[from('gyarados','intimidate','waterfall protect')],opponent:[from('excadrill','moldbreaker','ironhead protect')]}}
 for(const ground of [false,true]){
   board.bench.opponent[0].moves[0]=ground?'earthquake':'ironhead'
   const live=createPosition(owner,board,{turn:4})
   const lost=owner.clone(live)
   try{
     const reserve=lost.p1.pokemon.find(m=>m.species.id==='gyarados')
     reserve.hp=0
     reserve.fainted=true
     lost.p1.pokemonLeft--
     for(const knownOwn of [true,false]){
       const accounted={own:knownOwn,opponent:true}
       console.log(JSON.stringify({ground,knownOwn,valueOfKeepingReserve:value(live,accounted)-value(lost,accounted)}))
     }
   }finally{lost.destroy();live.destroy()}
 }
}
if(process.argv[2]==='regional'){
 const plans=[
 ['0385',1,'3415',[
 ['Kingambit','Defiant','Life Orb','kowtowcleave ironhead lowkick suckerpunch','Adamant'],
 ['Garchomp','Rough Skin','Garchompite Z','earthpower powergem dracometeor protect','Modest'],
 ['Farigiraf','Armor Tail','Sitrus Berry','psychic trickroom helpinghand protect','Sassy'],
 ['Torkoal','Drought','Charcoal','eruption weatherball heatwave protect','Quiet'],
 ['Delphox','Blaze','Delphoxite','heatwave nastyplot psychic protect','Timid'],
 ['Venusaur','Chlorophyll','Focus Sash','sleeppowder sludgebomb leafstorm protect','Modest']]],
 ['0453',2,'4215',[
 ['Sneasler','Unburden','White Herb','closecombat gunkshot rockslide protect','Adamant'],
 ['Incineroar','Intimidate','Sitrus Berry','partingshot flareblitz throatchop fakeout','Careful'],
 ['Rillaboom','Grassy Surge','Life Orb','grassyglide highhorsepower woodhammer fakeout','Adamant'],
 ['Froslass','Cursed Body','Froslassite','blizzard shadowball auroraveil protect','Timid'],
 ['Milotic','Competitive','Leftovers','muddywater coil hypnosis protect','Calm'],
 ['Garchomp','Rough Skin','Choice Scarf','rockslide stompingtantrum dragonclaw rocktomb','Adamant']]],
 ['0677',3,'4623',[
 ['Froslass','Cursed Body','Froslassite','blizzard shadowball auroraveil protect','Modest'],
 ['Volcarona','Flame Body','Focus Sash','overheat strugglebug ragepowder protect','Timid'],
 ['Kingambit','Defiant','Life Orb','kowtowcleave suckerpunch swordsdance protect','Adamant'],
 ['Salamence','Intimidate','Salamencite','hypervoice dracometeor tailwind protect','Timid'],
 ['Basculegion','Adaptability','Mystic Water','wavecrash lastrespects aquajet protect','Adamant'],
 ['Sneasler','Unburden','White Herb','gunkshot closecombat fakeout protect','Adamant']]],
 ['0877',4,'2315',[
 ['Farigiraf','Armor Tail','Sitrus Berry','psychic thunderbolt helpinghand trickroom','Quiet'],
 ['Incineroar','Intimidate','Chople Berry','flareblitz darkestlariat partingshot fakeout','Adamant'],
 ['Charizard','Blaze','Charizardite Y','heatwave weatherball ancientpower protect','Modest'],
 ['Sylveon','Pixilate','Fairy Feather','hypervoice moonblast yawn protect','Modest'],
 ['Venusaur','Chlorophyll','Focus Sash','leafstorm sludgebomb sleeppowder protect','Modest'],
 ['Garchomp','Rough Skin','Choice Scarf','rockslide stompingtantrum dragonclaw earthquake','Adamant']]]
 ]
 for(const [id,place,alt,sheet] of plans){
  const team=sheet.map(([species,ability,item,moves,nature])=>({species,ability,item,moves:moves.split(' '),nature,level:50,evs:{}}))
  valid(team)
  for(const [profile,order] of [['fast','auto'],['bulky',alt]])for(const policy of ['actor','defensive','search']){
    record('regional',{id,place,profile,order},[ours,setSP(team,profile)],['auto',order],['actor',policy],range(policy==='search'?4:12,64400+place*80))
  }
 }
}
if(process.argv[2]==='intervene'){
 for(const [build,orderB] of [[0,'1234'],[0,'auto'],[1,'5243'],[2,'6245']])
   for(const kind of ['actor','heuristic','aggressive','defensive','imitator','search'])
     record('opening',{build,orderB},[ours,foe(build)],['1645',orderB],['actor',kind],
       range(kind==='search'?8:30,57300+build*100))
}

// Offline experiment adapters. Importing does not schedule any games.
module.exports={owner,sim,dex,ours,seat,step,independent,realCommand,withoutActor,analyzeLive,rankPairs};
