'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {gate,runPolicy,pairedLower}=require('./race.cjs');
const {points}=require('./worlds.cjs');
const {owner,dex}=require('../../tools/strategy_eval.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {actions,privateWorldBoard}=require('../../tools/recovery_actions.cjs');
const styles=['heuristic','aggressive','defensive'];
test('terminal race cannot reward a delayed or unresolved loss',()=>{
 const vals=(a,b)=>[0,1].flatMap(world=>styles.map(style=>({world,style,values:[a,b]})));
 assert.equal(gate(vals(-1,null),2).winner,0); // unresolved lower equals loss
 assert.equal(gate(vals(null,1),2).winner,0); // unresolved anchor could win
 assert.equal(gate(vals(0,1),2).winner,1);
 assert.equal(gate(vals(-1,1).slice(0,5),2).winner,0);
 const z=vals(-1,1);z[0].values=[1,-1];assert.equal(gate(z,2).winner,0);
 assert.equal(pairedLower(null,null),-2);
});
test('both stress spread endpoints are legal, with no invented probability',()=>{
 const r={species:'Garchomp',moves:['Earthquake','Rock Slide'],sp:null};for(const hi of [false,true]){
  const v=points(dex,r,[3,4,5,12,13,14,19,23],hi);
  assert.equal(v.spe,hi?23:3);assert.equal(Object.values(v).reduce((a,b)=>a+b,0),66);assert(Object.values(v).every(n=>n>=0&&n<=32));
 }
});
const own={species:'rillaboom',ability:'Grassy Surge',item:'Assault Vest',moves:['woodhammer','grassyglide'],nature:'Adamant',evs:{hp:32,atk:32,spd:2}};
const fros=spe=>({species:'froslass',ability:'Cursed Body',item:'',moves:['icebeam'],nature:'Timid',evs:{spe,spa:32,hp:32-spe,spd:2}});
function witness(){
 const ledger={turn:8,pokemon:{own:{rillaboom:{hp:.05,active_turns:2}},opponent:{froslass:{hp:.05,active_turns:1}}},
 field:{terrain:{id:'grassyterrain',remaining:[2,2]}}};
 const scenarios=[10,32].map(spe=>({own:[own],opponent:[fros(spe)],bench:{own:[],opponent:[]},known_four:{own:true,opponent:true},allow_mega:{own:false,opponent:false}}));
 const b=createPosition(owner,scenarios[0],ledger);
 try{
  const pub=privateWorldBoard(b),l=owner.legal(b,0),cs=['move 1','move 2'].map(p=>l.find(c=>c.startsWith(p+' 1,')));
  assert(cs.every(Boolean));return {ledger,scenarios,candidates:cs.map(c=>actions(b.p1,c,pub))};
 }finally{b.destroy();}
}
test('native terminal racing can distinguish low-HP priority from dying before ordinary attack, robust across two worlds',()=>{
 const req=witness(),x=runPolicy(req,'terminal-race',()=>{},{maxChoose:480,softMs:3000,remainingMsAtDispatch:3000});
 assert.equal(x.complete,true,x.reason);assert.equal(x.racing.records.length,6);assert.equal(x.racing.winner,1);assert(x.racing.records.every(y=>y.values[0]===-1&&y.values[1]===1));
});
test('native racing does not publish an incompletely computed cell',()=>{
 const req=witness(),emitted=[];const x=runPolicy(req,'terminal-race',v=>emitted.push(v),{maxChoose:3,softMs:3000,remainingMsAtDispatch:3000});
 assert.equal(x.complete,false);assert.equal(emitted.length,0);assert(x.nodes<=3);
});
// Rebuild the predesignated development demo up to the first eligible late
// request; perturb the *private* simulator only in this metamorphic evaluator.
test('real local matched public prefixes ignore unobserved opponent points and future PRNG',()=>{
 const {sim,ours}=require('../../tools/strategy_eval.cjs'),panel=require('./panel.json');
 const {publicLines}=require('../../tools/offline_arena.cjs'),{buildSample}=require('../../tools/recovery_projection.cjs'),{makePublicContext}=require('../shared_student_v2/features.cjs');
 const {build,ready}=require('./worlds.cjs');
 const reg=[ours,panel.rosters[0].team],b=new sim.Battle({formatid:owner.format().id,seed:[381,29047,1903,(29047*787)%65536],send(){},p1:{name:'Practice',team:structuredClone(reg[0])},p2:{name:'Reference',team:structuredClone(reg[1])}});
 const prefix=[['team 1645','team 1234'],['move 1 1 mega, move 2 2','move 2, move 2'],['switch 3, switch 4',null],['move 3 2, move 2 1','move 2, switch 4'],[null,'switch 3, pass'],['move 1, move 1','move 4 2, move 4 2 mega'],[null,'pass, switch 4']];
 try{
  for(const row of prefix)for(let i=0;i<2;i++)if(row[i])assert(b.choose('p'+(i+1),row[i]));
  const project=w=>{const lines=publicLines(w),ctx=makePublicContext(w.p1,reg[0],0,lines),{sample,unsupported}=buildSample({b:w,i:0,ownTeam:reg[0],revision:7,lines});assert(ready(sample,unsupported));return {ctx,worlds:build({dex:w.dex,ctx,sample})};};
  const a=project(b);assert(a.worlds.scenarios?.length===2,a.worlds.reason);
  const hidden=owner.clone(b);
  try{
   hidden.prng=new sim.PRNG([991,443,301,901]);
   for(const m of hidden.p2.pokemon){
    m.storedStats.spe+=17;m.storedStats.def+=7;m.set.evs={...m.set.evs,spe:0};
   }
   assert.deepEqual(project(hidden),a);
  }finally{hidden.destroy();}
 }finally{b.destroy();}
});
