'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),z=require('node:zlib'),path=require('node:path'),{createHash}=require('node:crypto');
const base=path.resolve(__dirname,'../fixtures/competitive/md-progress-holdout-v1');
const meta=require(base+'.json'),raw=z.gunzipSync(fs.readFileSync(base+'.json.gz')),rows=JSON.parse(raw).regs;
test('frozen public M-D tournament fixture has distinct registrations and sources, not repeated seeds',()=>{
 assert.equal(createHash('sha256').update(raw).digest('hex'),meta.sha256);assert.equal(rows.length,8);
 assert.equal(new Set(meta.registrations.map(r=>r.event)).size,6);assert.equal(meta.source_events.filter(e=>e.excluded).length,1);
 for(const r of meta.registrations){
  assert.ok(r.place>=1&&r.place<=8&&r.players>=20);assert.ok(r.source.startsWith('https://play.limitlesstcg.com/tournament/'+r.event+'/player/'));assert.ok(r.source.endsWith('/teamlist'));
  const m=rows.find(x=>x.id===r.id);assert.ok(m&&m.team.length===6);assert.deepEqual(m.orders,r.orders);assert.equal(new Set(m.orders).size,2);
  for(const k of m.orders){assert.match(k,/^[1-6]{4}$/);assert.equal(new Set(k).size,4);}
  for(const x of m.team){assert.equal(x.moves?.length,4);assert.equal(Object.values(x.evs).reduce((a,b)=>a+b),66);}
  for(const q of meta.registrations.filter(v=>v.id!==r.id))assert.ok(new Set(q.family.split('/').filter(s=>r.family.split('/').includes(s))).size<5);
 }
});
test('additional historical check and untouched source reserve are explicitly separate',()=>{
 const q=require('../../research/progress/published-overlap.json');assert.equal(q.checks.length,8);assert.equal(q.checks.filter(r=>r.maximum>=5).length,1);assert.equal(q.checks.some(r=>r.maximum>=6),false);
 const v=JSON.parse(z.gunzipSync(fs.readFileSync(path.resolve(__dirname,'../../research/progress/untested-reserve.json.gz'))));
 assert.equal(v.primary_sha,meta.sha256);assert.equal(v.rosters.length,4);assert.equal(v.rosters.filter(x=>x.requested==='snow').length,2);assert.equal(v.rosters.filter(x=>x.requested==='commander').length,2);
 assert.equal(v.rosters.some(r=>r.outcome||r.score||r.wins),false);
});
