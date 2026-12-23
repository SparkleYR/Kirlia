'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {owner}=require('../../tools/strategy_eval.cjs');
const {make}=require('../../tools/endgame_guidance.cjs');
const {cfg,fixtures,run}=require('../../tools/recovery_strategy_endgame.cjs');
const {trial:speed}=require('../../tools/recovery_strategy_endgame_speed.cjs');
const {audit:items}=require('../../tools/recovery_strategy_endgame_items.cjs');

test('fresh forced replacement has two native legal reserves in both seats; expired continuation cannot begin',()=>{
 const f=fixtures.find(f=>f.id==='forced-switch-rain');
 for(const seat of cfg.seats){const b=make(f,seat),i=seat-1;try{
  assert.equal(b.sides[i].requestState,'switch');assert.equal(b.sides[1-i].requestState,'');
  const legal=owner.legal(b,i);assert.deepEqual(legal.sort(),['switch 3, pass','switch 4, pass']);
  for(const c of legal)assert.equal(run(b,i,c,null,cfg.held[0],1,'heuristic').replacements,1);
  assert.equal(run(b,i,legal[0],null,cfg.held[0],1,'heuristic',()=>true),null);
 }finally{b.destroy();}}
 assert.ok(Math.max(...cfg.planning)+71*Math.ceil(cfg.cap/cfg.planning.length)<Math.min(...cfg.probe));assert.ok(Math.max(...cfg.probe)<Math.min(...cfg.held));
});
test('native known Scarf/Mega, dynamic weather/terrain and Commander order controls in both seats',()=>{
 const rows=speed();assert.equal(rows.length,28);
 for(const seat of [1,2]){
  const at=(c,w=0)=>rows.find(x=>x.case===c&&x.seat===seat&&x.world===w);
  assert.equal(at('mega-normal').after[0].speed,189);assert.equal(at('mega-normal').first[1],'Draco Meteor');
  assert.equal(at('mega-scarf').before[1].speed,217);assert.equal(at('mega-scarf').first[1],'Dragon Energy');assert.equal(at('mega-scarf').after[0].hp,0);
  for(const k of ['mega-scarf-paralysed','mega-scarf-lost','mega-scarf-room'])assert.equal(at(k).first[1],'Draco Meteor');
  assert.equal(at('mega-scarf-wind-range',0).first[1],'Dragon Energy');assert.equal(at('mega-scarf-wind-range',1).first[1],'Draco Meteor');
  assert.equal(at('rain-switch-on').after[1].speed,260);assert.equal(at('rain-switch-on').first[1],'Wave Crash');
  assert.equal(at('rain-switch-sun').after[1].speed,130);assert.equal(at('rain-switch-sun').first[1],'Dragon Claw');assert.equal(at('rain-switch-neutral').first[1],'Dragon Claw');
  assert.equal(at('grassy-kept').first[1],'Grassy Glide');assert.equal(at('grassy-overwrite').first[1],'Dragon Pulse');assert.equal(at('grassy-overwrite').terrain,'psychicterrain');
  assert.equal(at('dozo-absent').before[1].speed,87);assert.equal(at('dozo-confirmed').before[1].speed,174);assert.equal(at('dozo-confirmed').first[1],'Wave Crash');
 }
});
test('64 restricted neutral M-D item damage envelopes match independent arithmetic; released calc gaps explicitly counted',()=>{
 const rows=items();assert.equal(rows.length,64);assert.ok(rows.every(x=>x.nativeMatchesAnalytical));
 const missing=rows.filter(x=>x.calculator===null),disagree=rows.filter(x=>x.nativeMatchesReleasedCalc===false);
 assert.equal(missing.length,16);assert.ok(missing.every(x=>x.case==='heatran-milotic'));assert.equal(disagree.length,12);
 assert.ok(disagree.every(x=>['Psychic','Focus Blast','Flamethrower'].includes(x.move)&&['specs','vest','attacker-item-lost','defender-item-lost'].includes(x.condition)));
});
