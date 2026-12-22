// Export the exact legal simulated sheet, including unmodified level-50 stats.
'use strict'
const fs=require('node:fs')
const {prepare}=require('./md_battles.cjs')
const {Battle}=require('../out/engine/md/upstream/dist/sim')
const paste=fs.readFileSync('../vgc/public/paired.txt','utf8').replaceAll('\r','').trim()
const {team}=prepare({team:{name:'Salamence and Sneasler',paste}})
const battle=new Battle({formatid:'gen9championsvgc2026regmd',seed:[61,23,73,7],
  p1:{name:'A',team:structuredClone(team)},p2:{name:'B',team:structuredClone(team)}})
try{
  const sets=battle.p1.pokemon.map(m=>{
    const stats=['hp','atk','def','spa','spd','spe']
    const data={name:m.species.name,item:m.getItem().name,ability:m.getAbility().name,nature:m.set.nature,
      moves:m.moves.map(id=>battle.dex.moves.get(id).name),points:stats.map(k=>m.set.evs[k]||0),
      stats:stats.map(k=>m.baseStoredStats[k])}
    if(data.points.reduce((a,b)=>a+b,0)!==66)throw Error('Unallocated SP')
    if(m.canMegaEvo){
      m.formeChange(m.canMegaEvo,m.getItem(),true)
      data.mega={stats:stats.map(k=>m.baseStoredStats[k]),ability:m.species.abilities[0]}
    }
    return data
  })
  fs.writeFileSync('src/python/kirlia/resources/md-practice.json',JSON.stringify({paste,sets},null,2)+'\n')
  console.table(sets.map(s=>[s.name,s.stats.join('/'),s.mega?.stats.join('/')]))
}finally{battle.destroy()}
