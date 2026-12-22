'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{fill,contract}=require('../../tools/tournament_panel.cjs');
const p=require('../fixtures/competitive/md-tournament-provenance-v1.json');
test('pinned panel records independent tournament IDs, source hashes, ranks and known-set overlap, not raw registrations',()=>{
 assert.equal(contract.length,3);assert.equal(new Set(contract.map(c=>c[0])).size,3);assert.equal(new Set(p.rosters.map(r=>r.roster)).size,3);
 for(const [i,r] of p.rosters.entries()){
  assert.equal(r.event,contract[i][0]);assert.match(r.source_sha256,/^[a-f0-9]{64}$/);assert.equal(r.team,undefined);
  assert.ok([1,2,3].includes(r.place));assert.equal(r.roster.split('/').length,6);assert.ok(r.known_individual_signatures>=0&&r.known_individual_signatures<=6);
 }
});
test('spread is a stated deterministic assumption, unknown public field refused',()=>{
 const s={id:'heatran',ability:'Flash Fire',name:'Heatran',nature:'Modest',item:'Life Orb',attacks:['Heat Wave','Earth Power','Flash Cannon','Protect']};
 assert.deepEqual(fill(s).evs,{spa:32,spe:32,hp:2});assert.equal(fill(s).species,'Heatran');
 assert.throws(()=>fill({...s,nature:null}));assert.throws(()=>fill({...s,attacks:['Protect','Protect','Heat Wave','Earth Power']}));
});
