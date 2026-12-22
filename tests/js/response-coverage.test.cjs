'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {observed,classSet,grade}=require('../../tools/bench_response_coverage.cjs');
test('observed first-turn classes distinguish voluntary switch from later pivot, and missing predictions from misses',()=>{
 const log=['|switch|p2a: nickname|Incineroar, L50|100/100','|move|p1a: other|Protect|p1a: other','|move|p2b: name|Tailwind|p2b: name','|drag|p2b: name|Heatran, L50|100/100','|turn|2'];
 const labels=observed(log,['rillaboom','pelipper']);
 assert.deepEqual(labels.map(a=>a.kind),['switch','move']);
 assert.deepEqual([...classSet(labels)],['switch','speed_control']);
 const no=grade({observed_opponent:labels},null);
 assert.equal(no.classes.speed_control.screened,null);
 assert.equal(no.screened_replies,null);
 const rows=[{scenario:0,relative_weight:1,actions:[{actor:'pelipper',move:'tailwind'},{actor:'rillaboom',move:'protect'}]}];
 const withReplies=grade({observed_opponent:labels,screened_opponent_responses:rows},null);
 assert.equal(withReplies.classes.switch.screened,false);
 assert.equal(withReplies.classes.speed_control.screened,true);
 assert.equal(withReplies.classes.speed_control.relative_share[0],1);
 assert.equal(withReplies.classes.coordinated_guard.screened,true);
 assert.equal(withReplies.classes.double_guard.screened,false);
});
