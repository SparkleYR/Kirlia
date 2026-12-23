'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {build}=require('../../tools/random_ladder_panel_v3.cjs');
const frame=require('../fixtures/competitive/md-ladder-frame-v3.json');
const frozen=require('../fixtures/competitive/md-ladder-draw-v3.json');
const sim=require('../../out/engine/md/upstream/dist/sim');
test('seeded M-D ladder panel remains distinct, legal and consistent with all disclosed set fields',()=>{
 const {panel,report}=build();assert.deepEqual(report,frozen);assert.equal(panel.rosters.length,4);assert.equal(frame.rows.length,6);
 const people=new Set(),v=new sim.TeamValidator(panel.format);
 for(const r of panel.rosters){
  const meta=report.rows.find(e=>e.id===r.id),f=frame.rows.find(e=>e.post===meta.post);people.add(f.player_group);
  assert.ok(f.rating>=1750);assert.ok(!v.validateTeam(structuredClone(r.team))?.length);
  for(const [i,m] of r.team.entries()){const orig=f.mons[i];assert.equal(sim.toID(m.species),orig.slug);
   if(orig.ability)assert.equal(sim.toID(m.ability),sim.toID(orig.ability));if(orig.moves.length)assert.deepEqual(m.moves.map(sim.toID),orig.moves.map(sim.toID));}
 }assert.equal(people.size,4);
});
