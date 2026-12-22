'use strict';
// Independent synthetic checks for the data consumed by the *offline* replay.
// No private data or trained weights. No capture service or game inputs.
const test=require('node:test'),assert=require('node:assert/strict');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs');
const {createPosition}=require('../../src/python/kirlia/simulator/live-model.cjs');
const owner=new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');
const mon=(species,moves,extra={})=>({species,moves,...extra});
const command=(b,i,slot=1)=>owner.legal(b,i).find(c=>new RegExp('^move '+slot+'(?: [12])?, pass$').test(c));
function run(b,seed=1){
  b.prng=new owner.sim.PRNG([131,311,seed*19+7,97]);
  const cmds=[command(b,0),command(b,1)];assert.ok(cmds.every(Boolean));
  return owner.advanceBattle(b,cmds);
}
test('postgame mirror: confirmed fresh Fake Out succeeds, unknown fallback does not',()=>{
  const sc={own:[mon('raichu',['thunderbolt'])],opponent:[mon('raichu',['fakeout'])]};
  for(const [age,success] of [[null,false],[0,true],[1,false]]){
    const b=createPosition(owner,sc,{turn:2,pokemon:{own:{raichu:{active_turns:1}},opponent:{raichu:{active_turns:age}}}});
    let w;try{
      w=run(b);const log=w.log.slice(b.log.length);
      assert.equal(log.some(l=>l.startsWith('|cant|p1a:')&&l.includes('|flinch')),success);
    }finally{w?.destroy();b.destroy();}
  }
});
test('postgame guard: proven previous success hydrates native stall and permits failures',()=>{
  const sc={own:[mon('umbreon',['protect'])],opponent:[mon('garchomp',['dragonclaw'])]};
  const cases=[{last_move:'protect',last_move_turn:3},
    {last_move:'protect',last_move_turn:3,protected_turn:3,protect_chain:1}];
  const successes=[];
  for(const [i,rec] of cases.entries()){
    const b=createPosition(owner,sc,{turn:4,pokemon:{own:{umbreon:rec}}});
    try{
      assert.equal(b.p1.active[0].volatiles.stall?.counter??0,i?3:0);
      let n=0;for(let seed=1;seed<=20;seed++){
        const w=run(b,seed);
        try{if(w.log.slice(b.log.length).some(l=>l.startsWith('|-singleturn|p1a:')&&l.includes('Protect')))n++;}
        finally{w.destroy();}
      }successes.push(n);
    }finally{b.destroy();}
  }
  assert.equal(successes[0],20);assert.ok(successes[1]<20);
});
test('restored Mega form has native stats and ability, with no second evolution command',()=>{
  const base=mon('salamence',['hypervoice'],{ability:'Intimidate',item:'Salamencite',nature:'Timid',evs:{spe:32,spa:32,hp:2}});
  const foe=mon('milotic',['protect']);
  const stale=createPosition(owner,{own:[base],opponent:[foe],allow_mega:{own:true}}, {turn:4});
  const restored=createPosition(owner,{own:[{...base,species:'salamencemega',ability:'Aerilate'}],opponent:[foe],allow_mega:{own:false}}, {turn:4});
  try{
    assert.equal(stale.p1.active[0].getStat('spe'),167);
    assert.equal(restored.p1.active[0].getStat('spe'),189);
    assert.equal(restored.p1.active[0].ability,'aerilate');
    assert.ok(owner.legal(stale,0).some(c=>c.includes('mega')));
    assert.ok(!owner.legal(restored,0).some(c=>c.includes('mega')));
  }finally{stale.destroy();restored.destroy();}
});
