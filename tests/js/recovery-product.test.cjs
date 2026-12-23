'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {key,actions,menuMap}=require('../../tools/recovery_actions.cjs');
const {ranked,decide}=require('../../tools/recovery_decision.cjs');
const {buildSample,menuPub}=require('../../tools/recovery_projection.cjs');
const {owner,sim,ours,step}=require('../../tools/strategy_eval.cjs');
const {select,explicitSeed}=require('../../tools/recovery_watch.cjs');
const {publicLines}=require('../../tools/offline_arena.cjs');
test('ambiguous native target is never accepted; a legal lower-ranked alternative can seed',()=>{
 const s={id:'p1',active:[{species:{id:'rillaboom'}}],activeRequest:{active:[{moves:[{id:'grassyglide'},{id:'protect'}]}]}};
 const commands=['move 1 1','move 1 2','move 2'],p={active:{p2a:{species:'Froslass',hp:'8/100'},p2b:{species:'Froslass',hp:'40/100'}}};
 const mapped=menuMap(s,commands,p),bad=actions(s,commands[0],p),good=actions(s,commands[2],p);
 assert.equal(mapped.get(key(bad)),null);
 assert.deepEqual(ranked([bad,good,good],mapped),[{command:'move 2',actions:good,rank:2}]);
 p.active.p2b.hp='0 fnt';assert.equal(actions(s,'move 1 2',p),null);
});
function fixture(){
 const b=new sim.Battle({formatid:owner.format().id,seed:[12,34,56,78],send(){},p1:{name:'A',team:structuredClone(ours)},p2:{name:'B',team:structuredClone(ours)}});
 step(b,['team 3614','team 1256']);const legal=owner.legal(b,0),s=buildSample({b,i:0,ownTeam:ours,revision:17,lines:publicLines(b)});
 assert.ok(s.sample);const p=menuPub(b.p1,s.pub),m=menuMap(b.p1,legal,p),slate=legal.map(c=>actions(b.p1,c,p)).filter(a=>a&&m.get(key(a))).slice(0,3);
 assert.equal(slate.length,3);return {b,legal,slate,seed:m.get(key(slate[0])),sample:s.sample};
}
function transport(f,checks,seedNodes=2,verify='partial'){
 let rev;return {invalidate(r){rev=r;},isCurrent(r){return r===rev;},async decide(p){
  const isVerify=p.arm==='recovery-verify';checks.push([p.arm,p.options.maxChoose]);
  const slate=isVerify?[f.slate[1]]:f.slate,choice=p.map([{slate}]);assert.ok(f.legal.includes(choice));
  const inc={stage:isVerify?'verified-grid':'public-actor',complete:!isVerify||verify!=='partial',accepted_at:isVerify&&verify==='late'?p.deadlineAt+1:performance.now()};
  p.onIncumbent({choice,state_revision:isVerify&&verify==='stale'?rev-1:rev,incumbent:inc});
  return {reason:'scripted',dispatch_ms:0,nodes_observed_at_cutoff:isVerify?6:seedNodes};
 }};
}
function forecast(f){return {modelId:'fixture',async drain(){},async requestUntil(){return {status:'scenarios_only',model_id:'fixture',request:{joint:true,ledger:f.sample.ledger,scenarios:[f.sample.scenario,f.sample.scenario,f.sample.scenario]}};}};}
test('expired, stale or incomplete verification cannot overwrite a timely native-menu incumbent',async()=>{
 const f=fixture();try{for(const mode of ['partial','late','stale']){
  const calls=[],first=[];const z=await decide({b:f.b,i:0,ownTeam:ours,revision:17,legal:f.legal,watchdog:transport(f,calls,2,mode),
    forecast:forecast(f),refine:true,budget:14,deadlineMs:5000,onFirst:c=>first.push(c)});
  assert.deepEqual(first,[f.seed]);assert.equal(z.choice,f.seed);assert.equal(z.record.generic_fallback,false);assert.equal(z.record.completed_batches,0);
  assert.deepEqual(calls,[['recovery-seed',14],['recovery-verify',12]]);assert.equal(z.record.native_calls,8);
 }}finally{f.b.destroy();}
});
test('seed exhausting the shared budget does not even start a forecast',async()=>{
 const f=fixture();try{const calls=[],first=[];const z=await decide({b:f.b,i:0,ownTeam:ours,revision:17,legal:f.legal,watchdog:transport(f,calls,12),refine:true,
  forecast:{drain(){throw Error('unexpected');}},budget:14,deadlineMs:4500,onFirst:c=>first.push(c)});
  assert.deepEqual(calls,[['recovery-seed',14]]);assert.deepEqual(first,[f.seed]);assert.equal(z.choice,f.seed);assert.equal(z.record.native_calls,12);assert.equal(z.record.reason,'no verification budget');
 }finally{f.b.destroy();}
});
test('watch launcher creates no match by itself; replay selects only its own regular saved names',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kirlia-watch-'));try{
  assert.throws(()=>select('replay',dir),/No saved watch match/);
  const a=select('watch',dir,new Date('2026-12-20T01:02:03.004Z'),22),b=select('watch',dir,new Date('2026-12-21T01:02:03.004Z'),22);
  assert.ok(a.includes('--actor')&&a.includes('tournament-draw'));assert.equal(fs.existsSync(a.at(-1)),false);
  fs.writeFileSync(a.at(-1),'a');fs.writeFileSync(b.at(-1),'b');fs.writeFileSync(path.join(dir,'my-private-team.json'),'x');
  fs.mkdirSync(path.join(dir,'practice-20270101T010101000Z-000000000000.json'));
  assert.deepEqual(select('replay',dir),['--replay',b.at(-1)]);assert.equal(fs.readFileSync(b.at(-1),'utf8'),'b');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('optional replayable watch seed accepts zero and upper endpoint, rejects ambiguous input',()=>{
 assert.equal(explicitSeed(undefined),undefined);assert.equal(explicitSeed('0'),0);assert.equal(explicitSeed('65535'),65535);
 for(const raw of ['65536','-1','foo',' 2','2.5','0003'])assert.throws(()=>explicitSeed(raw),/0 to 65535/);
});
