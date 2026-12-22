'use strict'
const fs=require('node:fs')
const path=require('node:path')
const cutoff=Date.parse('2026-12-20T00:00:00Z')/1000
const sides=['p1','p2']
const effectId=s=>s.toLowerCase().replace(/^move: /,'').replace(/[^a-z0-9]/g,'')
const guardians=new Set(['protect','detect','kingsshield','spikyshield','banefulbunker','silktrap'])
const knownFlags=new Set(['taunt','encore','disable','substitute','confusion','leechseed','yawn','recharge','flashfire','unburden'])
const clocks={tailwind:4,reflect:5,lightscreen:5,auroraveil:5,trickroom:5,
  electricterrain:5,grassyterrain:5,mistyterrain:5,psychicterrain:5,sunnyday:5,raindance:5,snow:5,sandstorm:5}
const weatherId=s=>({'sunnyday':'sunnyday',rain:'raindance',raindance:'raindance',snow:'snow',sandstorm:'sandstorm'}[effectId(s||'')])
function humanPositions(g,sim,build){
 const dex=sim.Dex.mod('champions')
 const info={p1:{sets:[],field:{},slots:{},seen:{}},p2:{sets:[],field:{},slots:{},seen:{}}}
 const snapshots=[]
 let turn=0, weather=null,terrain=null,trickroom=null, unsupported=false, beganMoves=false
 const label=s=>sim.toID(s.split(',')[0])
 const timed=(id)=>({id,start:turn || 1})
 const members=s=>Object.keys(s.slots).sort().map(k=>s.seen[s.slots[k]]).filter(r=>r.hp>0)
 const health=(m,s)=>{
   const [hp,status]=s.split(' ')
   const [n,d]=hp.replace(/[a-z]$/,'').split('/').map(Number)
   m.hp=d?n/d:0;m.status=status&&status!=='fnt'?status:null
 }
 for(const line of g.log.split('\n')){
   const [,op,subject,data,q]=line.split('|')
   if(!subject)continue
   const team=info[subject.slice(0,2)],slot=subject.slice(0,3)
   const mon=team?.seen[team?.slots[slot]]
   if(op==='showteam'){
     if(!data||!team){unsupported=true;break}
     team.sets=sim.Teams.unpack(line.slice(`|showteam|${subject}|`.length))||[]
     continue
   }
   if(op==='turn'){
     turn=+subject;beganMoves=false
     if(![1,3,5].includes(turn))continue
     if(sides.some(side=>members(info[side]).length!==2 || info[side].sets.length!==6))continue
     const worlds=['fast','bulky'].map(sp=>{
       const [a,b]=sides.map(side=>{
         const t=info[side],membersOn=members(t),known=Object.values(t.seen)
         const row=m=>{
           const p=build([m.set],sp)[0],species=dex.species.get(m.species)
           const ability=species.isMega?species.abilities[0]:m.ability||p.ability
           return {species:species.id,ability:sim.toID(ability),item:sim.toID(p.item),moves:p.moves.map(sim.toID),
                   nature:p.nature||'Serious',evs:p.evs,move_weights:{}}
         }
         return {active:membersOn.map(row),bench:known.filter(m=>m.hp>0&&!membersOn.includes(m)).map(row),
                 known:known.length===4,spent:t.mega,ledger:Object.fromEntries(known.map(m=>[m.species,{
                   hp:m.hp,status:m.status,boosts:m.boosts,volatiles:m.volatiles,item_active:m.item_active,
                   active_turns:m.acted?Math.max(1,turn-m.entry):Math.max(0,turn-m.entry-1),
                   ...(m.guard?{protect_chain:m.chain,protected_turn:m.guard}:{}),last_move:m.lastMove,fainted:m.hp===0,was_active:true
                 }]))}
       })
       const dur=(effect)=>({id:effect.id,remaining:[Math.max(1,clocks[effect.id]-(turn-effect.start)),Math.max(1,clocks[effect.id]-(turn-effect.start))]})
       const field=Object.fromEntries(Object.entries({weather,terrain,trickroom}).filter(([,e])=>!!e).map(([k,e])=>[k,dur(e)]))
       return structuredClone({a,b,field,
         conditions:sides.map(side=>Object.fromEntries(Object.entries(info[side].field).filter(([,e])=>!!e).map(([k,e])=>[k,dur(e)])))})
     })
     snapshots.push({turn,worlds,labels:{p1:{},p2:{}}})
     continue
   }
   if(['replace','swap','-transform','-revivalblessing','-swapsideconditions'].includes(op))unsupported=true
   if(unsupported)break
   if(op==='-weather'){
     weather=subject==='none'?null:!data?.includes('upkeep')&&weatherId(subject)?timed(weatherId(subject)):weather
   }
   if(['-fieldstart','-fieldend'].includes(op)){
     const id=effectId(subject),effect=op==='-fieldend'?null:timed(id)
     if(id.endsWith('terrain'))terrain=effect
     if(id==='trickroom')trickroom=effect
   }
   if(['-sidestart','-sideend'].includes(op)&&team){
     const id=effectId(data)
     if(clocks[id])team.field[id]=op==='-sideend'?null:timed(id)
   }
   if(op==='-clearallboost')for(const t of Object.values(info))for(const m of Object.values(t.seen))m.boosts={}
   const sample=snapshots.at(-1)
   const labels=sample?.turn===turn ? sample.labels[subject.slice(0,2)] : null
   if(['switch','drag'].includes(op) && team && data){
     const base=label(data), species=dex.species.get(base)
     const set=team.sets.find(m=>sim.toID(m.species)===base||sim.toID(m.name)===sim.toID(subject.slice(5)) ||
        sim.toID(m.species)===sim.toID(species.baseSpecies))
     if(!set){unsupported=true;break}
     if(labels && turn>0 && !beganMoves && mon?.hp>0 && op==='switch')labels[mon.species]='switch:'+base
     const rec=team.seen[sim.toID(set.species)]||{set,species:base,item_active:true}
     Object.assign(rec,{entry:turn,acted:false,boosts:{},volatiles:{},guard:0,chain:0,lastMove:null})
     health(rec,q)
     team.slots[slot]=sim.toID(set.species);team.seen[sim.toID(set.species)]=rec
     continue
   }
   if(!mon)continue
   if(op==='-mega'){
     team.mega=true
     const item=dex.items.get(q),form=(typeof item.megaStone==='string'?item.megaStone:item.megaStone?.[dex.species.get(mon.species).name])
     if(form)mon.species=sim.toID(form)
   }
   if(op==='detailschange'||op==='-formechange'){
     const form=dex.species.get(label(data))
     if(form.isMega){team.mega=true;mon.species=form.id}
     else if(form.id!==mon.species && !form.id.endsWith('busted'))unsupported=true
     if(form.id.endsWith('busted'))mon.disguise_busted=true
   }
   if(['-damage','-heal','-sethp'].includes(op))health(mon,data)
   if(op==='-status')mon.status=data
   if(op==='-curestatus')mon.status=null
   if(op==='faint')mon.hp=0
   if(op==='-enditem')mon.item_active=false
   if(op==='-item'){mon.item_active=true}
   if(op==='-ability')mon.ability=data
   if(['-boost','-unboost','-setboost'].includes(op)){
     mon.boosts[data]=op==='-setboost'?+q:Math.max(-6,Math.min(6,(mon.boosts[data]||0)+(+q)*(op==='-boost'?1:-1)))
   }
   if(op==='-clearboost')mon.boosts={}
   if(['-start','-end'].includes(op)){
     const k=effectId(data)
     if(knownFlags.has(k)){
       if(op==='-start')mon.volatiles[k]={}
       else delete mon.volatiles[k]
     }
   }
   if(op==='move'){
     beganMoves=true
     const m=effectId(data)
     if(labels && mon.set.moves.some(x=>sim.toID(x)===m) && !line.includes('[from]')){
       const original=sample.worlds[0][slot.startsWith('p1')?'a':'b'].active.find(x=>
         x.species===mon.species||sim.toID(dex.species.get(mon.species).baseSpecies)===x.species)
       if(original)labels[original.species]??=m
     }
     mon.acted=true
     mon.lastMove=m
     if(!guardians.has(m)){mon.chain=0;mon.guard=0}
   }
   if(op==='cant')mon.acted=true
   if(op==='-singleturn'&&guardians.has(effectId(data))){
     mon.chain=mon.guard===turn-1?mon.chain+1:1;mon.guard=turn
   }
 }
 return snapshots.filter(s=>s.turn===1||!unsupported||s!==snapshots.at(-1))
}
function testingPositions(root,sim,build){
 const seenIds=new Set()
 for(const dir of [path.join(root,'imitation'),'out/engine/md/full-games/replays','out/engine/md/audit-v2/cache/raw']){
   if(fs.existsSync(dir))for(const fn of fs.readdirSync(dir))seenIds.add(fn)
 }
 const games=[]
 for(const fn of fs.readdirSync(path.join(root,'replays'))){
   if(seenIds.has(fn))continue
   const g=JSON.parse(fs.readFileSync(path.join(root,'replays',fn)))
   if(g.uploadtime<cutoff || !g.log.includes('\n|win|') || !g.log.includes('|showteam|p2|'))continue
   const pair=[...g.log.matchAll(/^\|player\|p[12]\|([^|\n]+)/gm)].map(m=>sim.toID(m[1])).sort().join('/')
   const positions=humanPositions(g,sim,build)
   if(positions.length)games.push({id:g.id,uploaded:g.uploadtime,pair,positions})
 }
 const unique=new Map()
 for(const g of games.sort((a,b)=>a.uploaded-b.uploaded || a.id.localeCompare(b.id)))if(!unique.has(g.pair))unique.set(g.pair,g)
 return {unique:[...unique.values()],candidates:games.length}
}
module.exports={testingPositions}
