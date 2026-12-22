'use strict';
// Compare native Rest, unproven legacy hydration and new confirmed Rest proof.
// The unproven case is an uncertain status horizon, never successful Rest evidence.
const assert=require('node:assert/strict');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const owner=new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');
const world={
  own:[{species:'dondozo',ability:'Unaware',moves:['rest','wavecrash']}],
  opponent:[{species:'arcanine',ability:'Flash Fire',moves:['protect']}]
};
const choose=(b,s,slot)=>{
  const legal=owner.legal(b,s);
  // Explicitly target the real opposing active slot, not an empty ally.
  return slot===2?legal.find(x=>x.startsWith('move 2 1,')):
    legal.find(x=>x.startsWith('move '+slot+','));
};
const advance=(b,a)=>owner.advanceBattle(b,[choose(b,0,a),choose(b,1,1)]);
const logState=(b,start)=>b.log.slice(start).filter(l=>/\|cant\||\|-curestatus\||\|move\|p1a/.test(l));
let native,rested,after,hydrated,restoredAfter;
try {
  native=createPosition(owner,world,{turn:5,pokemon:{own:{dondozo:{hp:.4}}}});
  rested=advance(native,1);
  assert.equal(rested.p1.active[0].status,'slp');
  const restTime=rested.p1.active[0].statusState.time;
  after=advance(rested,2);
  const nativeLog=logState(after,rested.log.length);
  assert.equal(restTime,3);
  assert.ok(nativeLog.some(l=>l.includes('|cant|')&&l.endsWith('|slp')));
  const rows=[];
  for(let index=0;index<2;index++)for(const proven of [false,true]){
    hydrated=createPosition(owner,world,{turn:6,pokemon:{own:{dondozo:{hp:1,status:'slp',
        status_known:true,last_move:'rest',last_move_turn:5,
        ...(proven?{rest_sleep:{source:'confirmed Rest success',remaining:[3,3]}}:{})}}}},index);
    const stateTime=hydrated.p1.active[0].statusState.time;
    restoredAfter=advance(hydrated,2);
    const log=logState(restoredAfter,hydrated.log.length);
    rows.push({index,proven,stateTime,awake:log.some(l=>l.includes('|-curestatus|')&&l.includes('|slp')),
      attemptedWaveCrash:log.some(l=>l.includes('|move|p1a')&&l.includes('|Wave Crash|')),log});
    restoredAfter.destroy();restoredAfter=null;
    hydrated.destroy();hydrated=null;
  }
  console.log(JSON.stringify({native:{statusTime:restTime,log:nativeLog},restored:rows},null,2));
  assert.equal(rows[0].stateTime,1,'Unproven sleep history retains uncertain legacy model');
  assert.ok(rows[0].attemptedWaveCrash,'Expected unproven fast-wake possibility');
  for(const row of rows.filter(r=>r.proven)){
    assert.equal(row.stateTime,3);
    assert.equal(row.attemptedWaveCrash,false);
  }
}finally{
  for(const b of [restoredAfter,hydrated,after,rested,native])if(b)b.destroy();
}
