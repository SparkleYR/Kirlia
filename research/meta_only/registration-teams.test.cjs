'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const priorPath=path.join(__dirname,'observed-sets.json'),prior=require(priorPath),registration=require('./registration-teams.json');
test('all team references resolve into exactly the frozen joint prior, preserving every source conjunction',()=>{
 assert.equal(registration.priorSha256,createHash('sha256').update(fs.readFileSync(priorPath)).digest('hex'));
 assert.equal(registration.teams.length,1824);
 const counts={},topCounts={},players=new Set(),events={},withinEvent=new Set();
 for(const t of registration.teams){
  assert.ok(/^[a-z0-9]{32}$/.test(t.playerKey));
  assert.ok(!withinEvent.has(t.event+'/'+t.playerKey));withinEvent.add(t.event+'/'+t.playerKey); players.add(t.playerKey);
  assert.equal(t.sets.length,6);assert.ok(prior.events[t.event]);
  events[t.event]=(events[t.event]||0)+1;
  for(const ref of t.sets){
   const s=prior.species[ref.family]?.sets[ref.index];assert.ok(s&&s.sp===null);
   const k=ref.family+'/'+ref.index+'/'+t.event;counts[k]=(counts[k]||0)+1;
   if(t.placing&&t.placing<=8){const a=ref.family+'/'+ref.index;topCounts[a]=(topCounts[a]||0)+1;}
  }
 }
 assert.equal(players.size,1236);
 for(const [e,event] of Object.entries(prior.events))assert.equal(event.accepted,events[e]);
 for(const [f,b] of Object.entries(prior.species))for(const [i,s] of b.sets.entries()){
  for(const [e,n] of Object.entries(s.events))assert.equal(counts[f+'/'+i+'/'+e],n);
  assert.equal(topCounts[f+'/'+i]||0,s.topEight);
 }
});
