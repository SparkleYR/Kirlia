'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {audit}=require('./native_audit.cjs'),p=require('../meta_only/observed-sets.json');
const sha=crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'../meta_only/observed-sets.json'))).digest('hex');
const cat=(gap=[])=>({absentNames:gap,absentFromExactSpeciesPrior:gap.length,rowCount:gap.length,coveredByExactSpeciesPrior:0});
test('Terrain Extender missing registration is nevertheless a valid duration hypothesis',()=>{
 const r=audit({date:'2026-12-23',priorSha256:sha,records:[{species:'Rillaboom',datedRank:1,priorExactSpeciesRegistrations:p.species.rillaboom.total,coverage:{held_item:cat(['Terrain Extender'])},timingItems:[]}]});
 const e=r.records[0].gaps.held_item[0];assert.equal(e.status,'single-field legal witness');assert.equal(e.mechanism,'extends eligible terrain duration');
});
test('Mega forms, native speed and item mechanisms are separate and not synthetic sets',()=>{
 const r=audit({date:'2026-12-23',priorSha256:sha,records:[{species:'Garchomp',datedRank:11,priorExactSpeciesRegistrations:p.species.garchomp.total,coverage:{held_item:cat(['Focus Sash'])},timingItems:[{name:'Garchompite Z'},{name:'Garchompite'},{name:'Choice Scarf'}]}]});
 const a=r.records[0];assert.equal(a.baseSpeed,102);
 assert.deepEqual(a.timing.slice(0,2).map(x=>[x.form,x.megaBaseSpeed,x.priorItemCount]),[['Garchomp-Mega-Z',151,118],['Garchomp-Mega',92,1]]);
 assert.equal(a.timing[2].type,'speed multiplier while active');assert.equal(a.timing[2].priorItemCount,72);
 assert.equal(a.gaps.held_item[0].status,'single-field legal witness');assert.equal(r.totals['single-field legal witness'],1);
 assert.ok(!('hypotheticalSets'in r));
});
