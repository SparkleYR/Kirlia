'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {visibleHP,eligiblePrefix,grade,summarize}=require('../../tools/audit_public_reply_cutoffs.cjs');
const {auditLog}=require('../../tools/audit_public_response_turns.cjs');
const opening=[
 '|switch|p1a: anonymous|Arcanine, L50|100/100',
 '|switch|p1b: anonymous|Venusaur, L50|100/100',
 '|switch|p2a: anonymous|Pelipper, L50|100/100',
 '|switch|p2b: anonymous|Gyarados, L50|100/100',
 '|turn|1',
];
test('cutoff eligibility uses explicit public HP and prior observations only',()=>{
 const start=eligiblePrefix(opening);
 assert.equal(start.turn,1);
 assert.deepEqual(start.active,[['arcanine','venusaur'],['pelipper','gyarados']]);
 const suffix=['|move|p2a: anonymous|Hurricane|p1a: anonymous',
  '|-damage|p1a: anonymous|70/100','|turn|2'];
 const later=eligiblePrefix([...opening,...suffix]);
 assert.deepEqual(start.views[1].records.pelipper.moves,[]);
 assert.deepEqual(later.views[1].records.pelipper.moves,['hurricane']);
 assert.equal(later.explicit.slots.p1a.hp,.7);
 assert.equal(visibleHP(opening).slots.p1a.hp,1);
 const unknown=opening.map(l=>l.replace('Pelipper, L50|100/100','Pelipper, L50|unknown'));
 assert.match(eligiblePrefix(unknown).reason,/HP/);
 const fainted=[...opening,'|faint|p2a: anonymous','|turn|2'];
 assert.match(eligiblePrefix(fainted).reason,/actors/);
});
const protect={actor:'gyarados',kind:'move',move:'protect'};
const hurricane={actor:'pelipper',kind:'move',move:'hurricane'};
const switchTo=m=>({actor:'pelipper',kind:'switch',switch_to:m});
const scenario={opponent:[{species:'pelipper',moves:['hurricane','protect']},{species:'gyarados',moves:['waterfall','protect']}],
 bench:{opponent:[{species:'rillaboom',moves:['woodhammer']}]}};
const pair=(...actions)=>({actions});
const observed=(...labels)=>({labels,initial_actors:2,full_joint_observed:labels.length===2,unknown:labels.length===2?[]:['fainted_before_label']});
test('unseen switch and unrepresented move are not pruned or counted as exact measured pairs',()=>{
 const prediction={legal:[pair(switchTo('rillaboom'),protect)],
  responses:[pair(switchTo('rillaboom'),protect)]};
 const r=grade(observed(switchTo('heatran'),protect),scenario,prediction);
 assert.equal(r.joint_status,'representation-limited');
 assert.equal(r.labels[0].representation_limit,'switch destination not confirmed');
 assert.equal(r.labels[0].screened,null);
 assert.equal(r.class_coverage.find(x=>x.class==='switch').present_in_screen,true);
 const m=grade(observed({...hurricane,move:'tailwind'},protect),scenario,prediction);
 assert.equal(m.labels[0].representation_limit,'executed move not in inferred set');
 const s=summarize([{grade:r},{grade:m}],2);
 assert.equal(s.exact_joint_measured,0);assert.equal(s.exact_joint_screened,null);
});
test('individual action presence does not establish screened coordinated joint coverage',()=>{
 const prediction={legal:[pair(hurricane,protect)],
  responses:[pair(hurricane,{actor:'gyarados',kind:'move',move:'waterfall'}),
   pair({actor:'pelipper',kind:'move',move:'protect'},protect)]};
 const r=grade(observed(hurricane,protect),scenario,prediction);
 assert.equal(r.joint_status,'legal in inferred world, absent from screen');
 assert.ok(r.labels.every(a=>a.screened));
 const yes=grade(observed(hurricane,protect),scenario,{...prediction,responses:[pair(hurricane,protect)]});
 assert.equal(yes.joint_status,'screened');
 const censored=grade(observed(protect),scenario,prediction);
 assert.match(censored.joint_status,/incomplete/);
 const s=summarize([{grade:r},{grade:yes},{grade:censored}],3);
 assert.equal(s.exact_joint_measured,2);assert.equal(s.exact_joint_screened,1);
});
test('postgame labels are opt-in and capture initial actor only, without nickname strings',()=>{
 const lines=[...opening,'|switch|p2a: nickname|Rillaboom, L50|100/100',
  '|move|p2b: nickname|Protect|p2b: nickname','|win|public player'];
 const plain=auditLog(lines.join('\n')),labelled=auditLog(lines.join('\n'),{includeLabels:true});
 assert.equal(plain[0].labels,undefined);
 assert.deepEqual(labelled[0].labels,[switchTo('rillaboom'),protect]);
 assert.doesNotMatch(JSON.stringify(labelled),/nickname|public player/);
});
