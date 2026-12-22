'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {auditLog,summarize}=require('../../tools/audit_public_response_turns.cjs');
test('public postgame action tags separate voluntary switches, guard partners, pivots, replacements and missing labels',()=>{
 const log=[
  '|switch|p2a: nickname one|Pelipper, L50|100/100',
  '|switch|p2b: nickname two|Gyarados, L50|100/100',
  '|turn|1',
  '|switch|p2a: another nickname|Rillaboom, L50|100/100',
  '|move|p2b: nickname two|Protect|p2b: nickname two',
  '|turn|2',
  '|move|p2b: nickname two|Protect|p2b: nickname two',
  '|move|p2a: another nickname|U-turn|p1a: other',
  '|switch|p2a: nickname one|Pelipper, L50|100/100',
  '|turn|3',
  '|move|p1a: other|Thunderbolt|p2b: nickname two',
  '|faint|p2b: nickname two',
  '|move|p2a: nickname one|Protect|p2a: nickname one',
  '|switch|p2b: new|Heatran, L50|100/100',
  '|turn|4',
  '|cant|p2a: nickname one|par',
  '|move|p2b: new|Flamethrower|p1a: other|[from] Instruct',
  '|replace|p2b: new|Zoroark, L50|100/100',
  '|turn|5',
  '|move|p2a: nickname one|Protect|p2a: nickname one',
  '|move|p2b: new|Protect|p2b: new',
  '|faint|p2b: new',
  '|turn|6',
  '|move|p2a: nickname one|Protect|p2a: nickname one',
  '|win|some public player',
 ].join('\n');
 const turns=auditLog(log),s=summarize(turns);
 assert.equal(s.turns,6);assert.equal(s.initial_actor_slots,11);assert.equal(s.labelled_actions,8);
 assert.equal(s.two_actor_turns,5);assert.equal(s.full_joint_observed,3);
 assert.equal(s.voluntary_switch_actions,1);assert.equal(s.voluntary_switch_turns,1);
 assert.equal(s.guard_actions,6);assert.equal(s.guard_turns,5);
 assert.equal(s.coordinated_guard_turns,3);assert.equal(s.double_guard_turns,1);
 assert.equal(s.exact_protect_actions,6);assert.equal(s.coordinated_exact_protect_turns,3);assert.equal(s.double_exact_protect_turns,1);
 assert.equal(s.guard_partner_move_turns,1);assert.equal(s.guard_partner_switch_turns,1);
 assert.deepEqual(s.unknown_actions,{fainted_before_label:1,cant_before_label:1,forced_or_ambiguous_change:0,called_move_only:1,unobserved_or_not_requested:0});
 assert.deepEqual(s.unlabelled_slot_changes,{post_faint_replacement:1,explicit_forced_drag:0,pivot_followup:1,tagged_or_late_switch:0,identity_reveal:1});
 assert.equal(turns[5].coordinated_guard,false,'one living actor is not a coordinated joint action');
 assert.doesNotMatch(JSON.stringify(turns),/nickname|public player/);
});
test('forced drag and incoming action are not attributed to original actor; incomplete logs rejected',()=>{
 const replay=['|switch|p2a: foo|Pelipper, L50|100/100','|switch|p2b: bar|Gyarados, L50|100/100','|turn|1',
 '|drag|p2a: incoming|Rillaboom, L50|100/100',
 '|move|p2a: incoming|Wood Hammer|p1a: other',
 '|move|p2b: bar|Protect|p2b: bar','|tie'].join('\n');
 const s=summarize(auditLog(replay));
 assert.equal(s.voluntary_switch_actions,0);assert.equal(s.labelled_actions,1);
 assert.equal(s.unknown_actions.forced_or_ambiguous_change,1);assert.equal(s.unlabelled_slot_changes.explicit_forced_drag,1);
 assert.equal(s.coordinated_guard_turns,0);
 assert.throws(()=>auditLog(replay.replace('|tie','')),/Incomplete replay/);
});
