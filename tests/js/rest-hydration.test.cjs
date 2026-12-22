'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs');
const {createPosition}=require('../../src/python/kirlia/simulator/live-model.cjs');
const owner=new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');
const world={
  own:[{species:'dondozo',ability:'Unaware',moves:['rest','wavecrash']}],
  opponent:[{species:'arcanine',ability:'Flash Fire',moves:['protect']}]
};
const choose=(b,s,slot)=>owner.legal(b,s).find(x=>slot===2?x.startsWith('move 2 1,'):x.startsWith('move '+slot+','));
const step=(b,command)=>owner.advanceBattle(b,[command,choose(b,1,1)]);
const logState=(b,start)=>b.log.slice(start).filter(l=>/\|cant\||\|-curestatus\||\|move\|p1a/.test(l));
const didAttack=logs=>logs.some(l=>l.includes('|move|p1a')&&l.includes('|Wave Crash|'));
const denied=logs=>logs.some(l=>l.includes('|cant|p1a: Dondozo|slp'));
function hydrate(span,index,turn=6){
  return createPosition(owner,world,{turn,pokemon:{own:{dondozo:{hp:1,status:'slp',
    status_known:true,last_move:'rest',last_move_turn:5,
    ...(span?{rest_sleep:{source:'confirmed Rest success',remaining:span}}:{})}}}},index);
}
test('verified Rest hydration exactly matches native first two sleep denials and wake',()=>{
  let b=createPosition(owner,world,{turn:5,pokemon:{own:{dondozo:{hp:.4}}}});
  try {
    const rested=step(b,choose(b,0,1));b.destroy();b=rested;
    for(let ticks=3;ticks>=1;ticks--){
      assert.equal(b.p1.active[0].statusState.time,ticks);
      const after=step(b,choose(b,0,2));
      const nativeLog=logState(after,b.log.length);
      assert.equal(denied(nativeLog),ticks>1);
      assert.equal(didAttack(nativeLog),ticks===1);
      for(let idx=0;idx<2;idx++){
        const h=hydrate([ticks,ticks],idx,9-ticks);
        let next;
        try {
          assert.equal(h.p1.active[0].statusState.time,ticks);
          next=step(h,choose(h,0,2));
          const log=logState(next,h.log.length);
          assert.equal(denied(log),denied(nativeLog));
          assert.equal(didAttack(log),didAttack(nativeLog));
        } finally{if(next)next.destroy();h.destroy();}
      }
      b.destroy();b=after;
    }
  }finally{b.destroy();}
});
test('native switch away and back does not consume Rest sleeps',()=>{
  const scenario={own:[...world.own,{species:'heatran',moves:['protect']}],
    opponent:[...world.opponent,{species:'pelipper',moves:['protect']}],
    bench:{own:[{species:'rillaboom',ability:'Grassy Surge',moves:['protect']}]}};
  let b=createPosition(owner,scenario,{turn:5,pokemon:{own:{dondozo:{hp:.4}}}});
  try{
    let next=step(b,choose(b,0,1));b.destroy();b=next;
    assert.equal(b.p1.active[0].statusState.time,3);
    next=step(b,owner.legal(b,0).find(x=>x.startsWith('switch ')));b.destroy();b=next;
    const back=b.p1.pokemon.find(m=>m.species.id==='dondozo');
    assert.equal(back.statusState.time,3);
    next=step(b,owner.legal(b,0).find(x=>x.startsWith('switch ')));b.destroy();b=next;
    assert.equal(b.p1.active[0].species.id,'dondozo');
    assert.equal(b.p1.active[0].statusState.time,3);
  }finally{b.destroy();}
});
test('unknown Rest success is not asserted and uncertain counters keep endpoints',()=>{
  const unproven=hydrate(null,0),low=hydrate([1,3],1),high=hydrate([1,3],0);
  try{
    // Last move alone is not success. Keep the old generic sleep hypothesis.
    assert.equal(unproven.p1.active[0].statusState.time,1);
    assert.equal(low.p1.active[0].statusState.time,1);
    assert.equal(high.p1.active[0].statusState.time,3);
  }finally{for(const b of [unproven,low,high])b.destroy();}
});
