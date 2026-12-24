'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {owner,sim,ours}=require('../../tools/strategy_eval.cjs');
const {publicLines,board}=require('../../tools/offline_arena.cjs'),{menuPub}=require('../../tools/recovery_projection.cjs');
const {actions}=require('../../tools/recovery_actions.cjs');
const {makePublicContext}=require('../shared_student_v2/features.cjs'),{encodeContext,state}=require('../distillation_v2/encoder.cjs'),{slateFromEncoded}=require('../shared_slate_v2/slate.cjs');
const {select,runPolicy}=require('./nominate.cjs');
const panel=require('./panel.json');
test('predeclared public surrogate margins retain anchor below thresholds and prohibit duplicate alternative',()=>{
 const a={cmd:'anchor',pressure:.5,preserve:.4,evidence:1};
 assert.deepEqual(select([a,{cmd:'a',pressure:.60,preserve:.51,evidence:1}]),[]);
 const b=select([a,{cmd:'a',pressure:.8,preserve:.8,evidence:1},{cmd:'b',pressure:.2,preserve:.65,evidence:0}]);
 assert.deepEqual(b.map(x=>[x.cmd,x.source]),[['a','pressure'],['b','preservation-tempo']]);
});
function publicInput(v){
 const reg=panel.rosters[0].variant[v].team,b=new sim.Battle({formatid:owner.format().id,seed:[719,37061,2113,37061*133%65536],send(){},p1:{name:'Practice',team:structuredClone(ours)},p2:{name:'Reference',team:structuredClone(reg)}});
 try{
  assert(b.choose('p1','team 1645'));assert(b.choose('p2','team 1234'));
  const lines=publicLines(b),ctx=makePublicContext(b.p1,ours,0,lines),legal=owner.legal(b,0),anchor=legal[0];
  const e=encodeContext(b.dex,ctx,legal,anchor),s=slateFromEncoded(e,anchor),pub=menuPub(b.p1,board(lines)),x=state(b.dex,ctx),f=m=>b.dex.toID(b.dex.species.get(m.species).baseSpecies);
  const hp={own:Object.fromEntries(x.slots.filter(m=>m?.alive).map(m=>[f(m),m.hp])),foe:Object.fromEntries(x.foe.filter(m=>m?.alive).map(m=>[f(m),m.hp]))};
  return {publicLines:lines,ownRegistration:ours,ownRequest:structuredClone(b.p1.activeRequest),seat:0,rows:s.commands.map(cmd=>({cmd,actions:actions(b.p1,cmd,pub),features:e.x[e.commands.indexOf(cmd)]})),hp};
 }finally{b.destroy();}
}
test('Garchomp Z and Choice Scarf are different native hidden builds; equal public request yields equal meta nomination',()=>{
 const a=publicInput(0),b=publicInput(1);
 assert.notEqual(panel.rosters[0].variant[0].team[0].item,panel.rosters[0].variant[1].team[0].item);assert.deepEqual(a,b);
 const opts={maxChoose:480,softMs:8000,remainingMsAtDispatch:8000};
 const x=runPolicy(a,'public-fork-nominator',()=>{},opts),y=runPolicy(b,'public-fork-nominator',()=>{},opts);
 assert.deepEqual(x,y);assert(x.nodes>0);assert(x.nodes<=480);
});
test('native cap cannot yield a complete partially computed forecast nomination',()=>{
 const req=publicInput(0),e=[];const z=runPolicy(req,'public-fork-nominator',x=>e.push(x),{maxChoose:1,softMs:2000,remainingMsAtDispatch:2000});
 assert.equal(z.complete,false);assert.equal(e.length,0);assert(z.nodes<=1);
});
