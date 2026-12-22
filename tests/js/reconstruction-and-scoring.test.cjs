'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {Simulator} = require('../../src/python/kirlia/simulator/bridge.cjs');
const {createPosition, value} = require('../../src/python/kirlia/simulator/live-model.cjs');
const owner = new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');

test('swapping the reconstructed players and knowledge flags negates board value', () => {
  const slow=[{species:'heatran',moves:['protect','heatwave']}];
  const fast=[{species:'garchomp',moves:['earthquake','protect']}];
  const a=createPosition(owner,{own:slow,opponent:fast},{});
  const b=createPosition(owner,{own:fast,opponent:slow},{});
  try {
    for (const own of [true,false]) for (const opponent of [true,false]) {
      const x=value(a,{own,opponent}), y=value(b,{own:opponent,opponent:own});
      assert.ok(Math.abs(x+y)<1e-9, JSON.stringify({own,opponent,x,y}));
    }
  } finally { a.destroy(); b.destroy(); }
});

test('reconstruction never revives confirmed fainted combatants at one HP', () => {
  const scenario={
    own:[{species:'garchomp',moves:['earthquake']},{species:'pelipper',moves:['protect']}],
    opponent:[{species:'heatran',moves:['protect']}],
    bench:{own:[{species:'rillaboom',moves:['fakeout']}]}
  };
  const b=createPosition(owner,scenario,{turn:4,pokemon:{own:{
    pelipper:{hp:0,confirmed_faint:true},rillaboom:{hp:0,fainted:true}
  }}});
  try {
    assert.equal(b.p1.pokemonLeft,1);
    assert.equal(b.p1.active[1].hp,0);
    assert.equal(b.p1.pokemon[2].fainted,true);
    assert.ok(owner.legal(b,0).every(cmd=>cmd.endsWith(', pass') && !cmd.includes('switch')));
  } finally { b.destroy(); }
});

test('shortlist scores HP and knockout once per target, while preserving a backup for misses', () => {
  const {jointImpact} = require('../../src/python/kirlia/simulator/live-model.cjs');
  const hit=(target,hp,min,max,accuracy=100)=>({target,target_hp:hp,min,max,accuracy,safe_alternative:true});
  const guaranteed=hit('left',.04,.20,.25);
  assert.equal(jointImpact([[guaranteed],[guaranteed]]),jointImpact([[guaranteed]]));
  const uncertain={...guaranteed,accuracy:75};
  assert.ok(jointImpact([[uncertain],[guaranteed]])>jointImpact([[uncertain]]));
  const offTarget=hit('right',1,.20,.20);
  assert.ok(jointImpact([[guaranteed],[offTarget]])>jointImpact([[guaranteed],[guaranteed]]));
  const chip=hit('left',.6,.30,.40);
  assert.ok(jointImpact([[chip],[chip]])>2*jointImpact([[chip]]));
});

test('splitting a move into two possible targets does not double its reply mass', () => {
  const {replyWeights} = require('../../src/python/kirlia/simulator/live-model.cjs');
  const replies=[
    {choice:'attack left',actions:[{slot:0,move:'moonblast',target:'a'}]},
    {choice:'attack right',actions:[{slot:0,move:'moonblast',target:'b'}]},
    {choice:'protect',actions:[{slot:0,move:'protect'}]}
  ];
  const weights=replyWeights(replies, a=>a.target==='a'?2:1);
  assert.equal(weights.get('attack left')+weights.get('attack right'),2);
  assert.equal(weights.get('protect'),1);
  assert.equal(weights.get('attack left'),2*weights.get('attack right'));
  const uniform=replyWeights(replies,()=>1);
  assert.equal(uniform.get('attack left')+uniform.get('attack right'),uniform.get('protect'));
});

test('the simulator reply exposes relative weights and an additive score for each recommendation', () => {
  const {analyzeLive}=require('../../src/python/kirlia/simulator/live-model.cjs');
  const scenario={
    own:[{species:'garchomp',moves:['dragonclaw','protect']}],
    opponent:[{species:'heatran',moves:['earthpower','protect']}]
  };
  const result=analyzeLive(owner,{scenarios:[scenario],ledger:{turn:2},depth:1});
  assert.ok(result.recommendations.length);
  assert.match(result.search.reply_weight_kind,/not calibrated/);
  assert.ok(result.scenarios[0].responses.length);
  for (const r of result.scenarios[0].responses) assert.ok(r.relative_weight>=0);
  for (const row of result.recommendations) {
    const total=Object.values(row.score_components).reduce((a,b)=>a+b,0);
    assert.ok(Math.abs(total-row.score)<1e-9);
  }
});
