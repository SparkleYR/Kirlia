'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {verify,loadPanel,pairs,FIRST_MATCHED_BLOCKS}=require('../../tools/clock_panel.cjs');
const {loadPanel:loadPrevious}=require('../../tools/bench_panel.cjs');
const canonical=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
test('fresh clock holdout is frozen, legal, covers eleven archetypes, and avoids prior/external exact rosters',()=>{
 const panel=loadPanel(),result=verify(panel);
 assert.equal(result.sha256,'c812a4fbc4789b0fb35172ca0cc453105061fdc5edc68dda89a069ee2e270fb3');
 assert.equal(result.rosters,33);
 assert.equal(Object.keys(result.coverage).length,11);
 assert.deepEqual(FIRST_MATCHED_BLOCKS,[
  'trick-room-clock-2','tailwind-clock-2','rain-clock-2',
  'snow-clock-2','commander-clock-2','redirection-clock-2'
 ]);
 assert.equal(new Set(FIRST_MATCHED_BLOCKS.map(id=>panel.rosters.find(r=>r.id===id).archetype)).size,6);
 assert.deepEqual(panel.rosters.filter(r=>r.split==='development'),loadPrevious().rosters.filter(r=>r.split==='development'));
 for(const row of panel.rosters.filter(r=>r.split==='holdout')){
   assert.equal(row.team.length,6);
   assert.notEqual(row.lead.slice(0,2),row.altLead.slice(0,2));
   for(let i=0;i<row.team.length;i++){
     const mon=row.team[i],[species,...tags]=row.required_tags[i].split('+');
     assert.equal(canonical(mon.species),species);
     const sig=[mon.ability,mon.item,...mon.moves].map(canonical);
     assert.ok(tags.every(t=>sig.includes(t)),row.id+': '+tags.join(' '));
     assert.ok(Object.values(mon.evs).every(v=>Number.isInteger(v)&&v>=0&&v<=32));
     assert.ok(Object.values(mon.evs).reduce((a,b)=>a+b,0)<=66);
   }
 }
});
test('predeclared clock trials are deterministic two-seat pairs with fresh seed IDs',()=>{
 const panel=loadPanel(),prior=loadPrevious();
 assert.equal(new Set(panel.seeds).size,4);
 assert.ok(panel.seeds.every(seed=>!prior.seeds.includes(seed)));
 for(const [split,count] of [['development',11],['holdout',22]]){
   const trials=pairs(panel,split);
   assert.equal(trials.length,count*panel.seeds.length*2);
   assert.deepEqual(trials,pairs(loadPanel(),split));
   for(let i=0;i<trials.length;i+=2){
     const a=trials[i],b=trials[i+1];
     assert.equal(a.swap,false);
     assert.deepEqual({...a,swap:true},b);
   }
 }
});
