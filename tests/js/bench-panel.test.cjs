'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {verify,loadPanel,pairs}=require('../../tools/bench_panel.cjs');
test('fixed synthetic competitive roster split is M-D legal and disjoint from shipped roster priors',()=>{
 const panel=loadPanel(),result=verify(panel);
 assert.equal(result.sha256,'d22d936ef39d44b09e4b99ce625c12810b0a03ee3a87c9220a3e9adcf16bc373');
 assert.equal(result.rosters,33);
 assert.equal(Object.keys(result.coverage).length,11);
 const canonical=x=>x.toLowerCase().replace(/[^a-z0-9]/g,'');
 for(const row of panel.rosters){
   assert.equal(row.team.length,6);
   for(let i=0;i<row.team.length;i++){
     const mon=row.team[i], [species,...tags]=row.required_tags[i].split('+');
     assert.equal(canonical(mon.species),species);
     const signature=[mon.ability,mon.item,...mon.moves].map(canonical);
     assert.ok(tags.every(tag=>signature.includes(tag)),row.id+': '+tags.join(' '));
     assert.ok(Object.values(mon.evs).every(x=>Number.isInteger(x)&&x>=0&&x<=32));
     assert.ok(Object.values(mon.evs).reduce((a,b)=>a+b,0)<=66);
   }
 }
});
test('seed-paired trials are reproducible with exactly two seats per roster and seed',()=>{
 const panel=loadPanel();
 for(const [split,rosterCount] of [['development',11],['holdout',22]]){
   const trials=pairs(panel,split);
   assert.equal(trials.length,rosterCount*panel.seeds.length*2);
   assert.deepEqual(trials,pairs(loadPanel(),split));
   assert.equal(new Set(trials.map(t=>t.roster_id)).size,rosterCount);
   for(let i=0;i<trials.length;i+=2){
     const a=trials[i],b=trials[i+1];
     assert.equal(a.swap,false);assert.equal(b.swap,true);
     assert.deepEqual({...a,swap:true},b);
   }
 }
});

test('external smoke manifest is post-baseline, post-freeze publication, with distinct visible rosters and no raw names or outcomes',()=>{
 const fs=require('node:fs'),path=require('node:path'),{gunzipSync}=require('node:zlib');
 const root=path.resolve(__dirname,'../..');
 const fixture=path.join(root,'tests/fixtures/competitive/md-external-smoke-20261222.json');
 const raw=fs.readFileSync(fixture);
 assert.equal(require('node:crypto').createHash('sha256').update(raw).digest('hex'),
   'b03bb740302ef6ec282fb0e312580752d1f28a3066a1b92401380dd7d7408bdc');
 const doc=JSON.parse(raw);
 const rosterKey=xs=>xs.map(x=>x.toLowerCase().replace(/[^a-z0-9]/g,'')).sort().join('/');
 const field=JSON.parse(gunzipSync(fs.readFileSync(path.join(root,'src/python/kirlia/resources/md-field.json.gz'))));
 const evidence=JSON.parse(gunzipSync(fs.readFileSync(path.join(root,'src/python/kirlia/resources/md-opponent-evidence.json.gz'))));
 const seen=new Set([...loadPanel().rosters.map(r=>r.roster_key),...field.rosters.map(([r])=>rosterKey(r)),
   ...evidence.top_sheets.map(s=>rosterKey(s.map(r=>r[0])))]);
 assert.equal(doc.games.length,4);
 for(const game of doc.games){
   assert.match(game.id,/^gen9championsvgc2026regmd-\d+$/);
   assert.ok(+new Date(game.upload_utc)>+new Date(doc.metadata.cutoff_utc));
   assert.ok(+new Date(game.earliest_protocol_timestamp_utc)>+new Date('2026-12-22T06:05:16Z'));
   assert.ok(game.turns_observed>0);
   for(const [i,side] of ['p1','p2'].entries()){
     assert.equal(game.teams[side].length,6);
     const key=rosterKey(game.teams[side]);
     assert.equal(key,game.roster_keys[i]);
     assert.ok(!seen.has(key));seen.add(key);
   }
   for(const k of ['players','winner','log'])assert.ok(!(k in game));
 }
});
