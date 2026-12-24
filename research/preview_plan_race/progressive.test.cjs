'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PreviewController}=require('./progressive.cjs'),G=require('./game.cjs'),{sha}=require('./common.cjs'),fs=require('node:fs'),path=require('node:path');
const panel=require('./out/panel.json'),q={ownTeam:panel.selected[0].variants[0],foeSpecies:panel.selected[1].species,trainingHash:sha(fs.readFileSync(path.join(__dirname,'out/training.json')))};
const plans=G.candidates(G.rankPlans(q.ownTeam,q.foeSpecies)),anchor=plans[0],other=plans[1];
function good(){
 const screen=Array.from({length:4},(_,i)=>({world:i>>1,bring:i%2,mode:i%2?'pressure':'control'}));
 const confirm=Array.from({length:8},(_,i)=>({world:2+(i>>2),bring:(i>>1)%2,mode:i%2?'pressure':'control'}));
 return {anchor,order:other,games:36,reason:'confirmation-complete',contexts:{screen,confirm},screenRows:Object.fromEntries(plans.map(order=>[order,screen.map(()=>({score:order===other?1:0}))])),confirmRows:{[anchor]:confirm.map(()=>({score:0})),[other]:confirm.map(()=>({score:1}))}};
}
function fakeFactory(all){
 return ()=>{const w=new EventEmitter();w.terminate=()=>{w.terminated=true;return new Promise(()=>{});};all.push(w);return w;};
}
test('real offline preview computes valid stock before native racing worker start and preserves it on tiny deadline',async()=>{
 const events=[],controller=new PreviewController({publish:e=>events.push(e)});
 try{
 const x=controller.begin(q,1,80);assert.equal(x.initial.order,anchor);assert.equal(events[0].stage,'stock-anchor');assert.equal(events[0].revision,1);
 const out=await x.done;assert.equal(out.order,anchor);assert.equal(out.revision,1);assert.equal(out.stage,'stock-final');
 }finally{controller.close();}
});
test('newer native preview invalidates old worker immediately; accepted complete refinement never awaits teardown',async()=>{
 const workers=[],events=[],controller=new PreviewController({publish:x=>events.push(x),worker:fakeFactory(workers)});
 const a=controller.begin(q,1,500),b=controller.begin(q,2,500);assert.equal((await a.done).stage,'discarded');
 await new Promise(resolve=>setImmediate(resolve));assert.equal(workers[0].terminated,true);workers[0].emit('message',{type:'complete',result:good()});
 workers[1].emit('message',{type:'complete',result:good()});const newResult=await b.done;
 assert.equal(newResult.stage,'refined');assert.equal(newResult.order,other);await new Promise(resolve=>setImmediate(resolve));assert.equal(workers[1].terminated,true);
 assert.deepEqual(events.map(e=>[e.revision,e.stage]),[[1,'stock-anchor'],[2,'stock-anchor'],[2,'refined']]);controller.close();
});
test('partial and unauthorized or late results cannot replace valid stock; monotone revision enforced',async()=>{
 const workers=[],events=[];let now=0;const controller=new PreviewController({publish:x=>events.push(x),worker:fakeFactory(workers),now:()=>now});
 const a=controller.begin(q,8,150);assert.throws(()=>controller.begin(q,7,150),/revision/);
 const partial=good();partial.confirmRows[other].pop();workers[0].emit('message',{type:'complete',result:partial});assert.equal((await a.done).stage,'stock-final');
 const b=controller.begin(q,9,150);now=151;workers[1].emit('message',{type:'complete',result:good()});assert.equal((await b.done).reason,'deadline');
 assert.ok(events.every(x=>x.order===anchor));controller.close();
});
test('revision snapshot is independent of caller mutation, invalid rollout scores are rejected',async()=>{
 const workers=[],events=[];const captured=[];const req=structuredClone(q);
 const controller=new PreviewController({worker:o=>{captured.push(o.workerData);return fakeFactory(workers)();},publish:x=>{events.push(x);if(x.stage==='stock-anchor')req.foeSpecies.reverse();}});
 const a=controller.begin(req,11,500);assert.deepEqual(captured[0].foeSpecies,q.foeSpecies);const x=good();x.confirmRows[other][0].score=NaN;workers[0].emit('message',{type:'complete',result:x});assert.equal((await a.done).stage,'stock-final');controller.close();
});
