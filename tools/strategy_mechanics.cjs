'use strict'
const assert = require('node:assert/strict')
function check(owner, createPosition, assertReport){
 const {sim}=owner
 const base={own:[
  {species:'sneasler',moves:['closecombat','fakeout','protect','direclaw'],ability:'unburden',item:'whiteherb',nature:'Jolly',evs:{spe:32,atk:32,hp:2}},
  {species:'primarina',moves:['moonblast','protect','hypervoice','haze'],ability:'liquidvoice',item:'leftovers'}],
  opponent:[
  {species:'heatran',moves:['earthpower','protect','flashcannon','heatwave'],ability:'flashfire'},
  {species:'charizard',moves:['protect','heatwave','solarbeam','ancientpower'],ability:'blaze',item:'charizarditey'}],
  allow_mega:{own:true,opponent:true},bench:{own:[],opponent:[]}}
 const initial=()=>({turn:1,pokemon:{own:{sneasler:{active_turns:0},primarina:{active_turns:0}},opponent:{heatran:{hp:.02},charizard:{}}}})
 function replay(name,scenario,state,commands,verify){
   const b=createPosition(owner,scenario,state)
   let next
   try{
     next=commands.reduce((prev,pair)=>{
       const work=owner.advanceBattle(prev,pair)
       if(prev!==b)prev.destroy()
       return work
     },b)
     verify(next,b)
     assertReport(name)
   } finally{if(next!==b)next?.destroy();b.destroy()}
 }
 replay('Fainted single-target foe retargets to the remaining foe',base,initial(),[
   ['move 1 1, move 1 1','move 3 1, move 2']
 ],b=>{
   assert.ok(b.p2.pokemon[0].fainted)
   assert.ok(b.log.some(l=>l.startsWith('|move|p1b: Primarina|Moonblast|p2b: Charizard')))
   assert.ok(b.p2.pokemon[1].hp<b.p2.pokemon[1].maxhp)
 })
 replay('Protect resets after another move, fresh Protect succeeds',base,initial(),[
   ['move 3, move 2','move 2, move 1'],['move 4 2, move 2','move 2, move 1'],['move 3, move 2','move 2, move 1']
 ],b=>{
   assert.equal(b.p1.pokemon[0].volatiles.stall.counter,3)
   assert.equal(b.log.filter(l=>l.startsWith('|-singleturn|p1a: Sneasler|Protect')).length,2)
 })
 replay('Fake Out is legal on entry and disabled on the next turn',base,initial(),[
   ['move 2 2, move 2','move 2, move 2']
 ],b=>{
   assert.ok(b.log.some(l=>l.startsWith('|cant|p2b: Charizard|flinch')))
   assert.equal(b.p1.activeRequest.active[0].moves.find(m=>m.id==='fakeout').disabled,true)
   assert.ok(!owner.legal(b,0).some(choice=>choice.startsWith('move 2 ')))
 })
 replay('Mega Y sets sun and consumes side Mega availability',base,initial(),[
   ['move 3, move 2','move 2, move 1 mega']
 ],b=>{
   assert.equal(b.p2.pokemon[1].species.id,'charizardmegay')
   assert.equal(b.field.weather,'sunnyday')
   assert.equal(b.field.weatherState.duration,4)
   assert.ok(!owner.legal(b,1).some(x=>x.includes('mega')))
 })
}
module.exports={check}
