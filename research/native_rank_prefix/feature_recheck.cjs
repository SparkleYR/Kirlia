'use strict';
// Efficiency-only replay of the SAME registered fit prefixes. The actual
// branch outcomes in the prior archive are never read by the feature function,
// not fitted, not treated as a second independent outcome study.
const assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,ours}=require('../../tools/strategy_eval.cjs');
const {publicLines,board}=require('../../tools/offline_arena.cjs'),{buildSample,menuPub}=require('../../tools/recovery_projection.cjs');
const {makePublicContext}=require('../shared_student_v2/features.cjs'),{actions}=require('../../tools/recovery_actions.cjs');
const base=require('../public_expectation/rollout.cjs'),fast=require('./optimized_rollout.cjs'),panel=require('../public_expectation/panel.json');
const archived=JSON.parse(zlib.gunzipSync(fs.readFileSync(require('node:path').join(__dirname,'../public_expectation/fit-evidence.json.gz'))));
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function request(d){
 const c=d.c,opp=panel.rosters[c.r].variant[c.variant].team,reg=c.seat?[opp,ours]:[ours,opp],b=new sim.Battle({formatid:owner.format().id,seed:[719,c.prefixSeed,2113,c.prefixSeed*133%65536],send(){},p1:{name:c.seat?'Reference':'Practice',team:structuredClone(reg[0])},p2:{name:c.seat?'Practice':'Reference',team:structuredClone(reg[1])}});
 try{
  for(const step of d.prefix)for(const [i,z] of step.cmds.entries())if(step.phase[i])assert(b.choose(b.sides[i].id,z));
  const w=owner.clone(b);w.prng=new sim.PRNG([123,456,789,1011]);
  try{
   const i=c.seat,l=publicLines(w),s=w.sides[i],ctx=makePublicContext(s,reg[i],i,l),pub=menuPub(s,board(l)),live=s.active.filter(m=>m&&!m.fainted&&m.hp>0).length===1;
   const action=z=>{const a=actions(s,z,pub);return live&&a?.length===1?[{...a[0],slot:0}]:a;};
   const anchor=d.fork.cmds[i],candidates=[{cmd:anchor,actions:action(anchor)},...d.fork.nomination.accepted.map(z=>({cmd:z.cmd,actions:action(z.cmd),source:z.source}))];
   assert.equal(hash({ctx,candidates}),d.fork.nomination.publicKey,'public prefix hash differs');
   const x=buildSample({b:w,i,ownTeam:reg[i],revision:7,lines:l});
   assert(x.sample&&!x.unsupported,'archived verified public sample unavailable '+x.unsupported);
   return {ctx,sample:x.sample,candidates:candidates.map(z=>z.actions),anchor};
  }finally{w.destroy();}
 }finally{b.destroy();}
}
function measure(req,impl,clock){
 const t=performance.now(),z=impl.runPolicy(structuredClone(req),'public-expected-terminal',()=>{},{maxChoose:478,softMs:clock,remainingMsAtDispatch:clock});
 return {elapsed:performance.now()-t,complete:z.complete,reason:z.reason,native:z.nodes,feature:z.outcomeFeature??null};
}
function check(){
 const out=[];
 for(const [i,d] of archived.entries()){
  assert.equal(d.status,'fork');
  const req=request(d);let a,b,ua,ub;
  // Alternate order to avoid warming one implementation's JIT for the other.
  if(i%2){b=measure(req,fast,2500);a=measure(req,base,2500);}else{a=measure(req,base,2500);b=measure(req,fast,2500);}
  if(a.complete&&b.complete)assert.deepEqual(a.feature,b.feature,'timed feature differs');
  // Independent ample *timing* diagnostic only; exact same native work cap
  // checks all available complete features including original timed-out ones.
  if(i%2){ub=measure(req,fast,12000);ua=measure(req,base,12000);}else{ua=measure(req,base,12000);ub=measure(req,fast,12000);}
  assert.equal(ua.complete,ub.complete,'different unlimited completion');assert.equal(ua.reason,ub.reason,'different unlimited reason');
  assert.equal(ua.native,ub.native,'different native transitions');
  if(ua.complete){assert.deepEqual(ua.feature,ub.feature,'isolated full feature differs');if(a.complete)assert.deepEqual(ua.feature,a.feature);if(b.complete)assert.deepEqual(ua.feature,b.feature);if(d.fork.nomination.feature)assert.deepEqual(ua.feature,d.fork.nomination.feature,'original archived full feature differs');}
  out.push({c:d.c,publicKey:d.fork.nomination.publicKey,originalComplete:!!d.fork.nomination.feature,slow:a,fast:b,ampleSlow:ua,ampleFast:ub});
  console.error(i,d.c.id,a.complete,b.complete,ua.complete,Math.round(a.elapsed),Math.round(b.elapsed));
 }
 return out;
}
if(require.main===module)console.log(JSON.stringify(check()));
module.exports={request,measure,check};
