'use strict';
// Separate process: re-read the frozen panel and play only saved commands into a
// fresh native interpreter. Never recompute a timed decision as a first attempt.
const fs=require('node:fs'),path=require('node:path'),G=require('./game.cjs'),R=require('./race.cjs'),C=require('./campaign.cjs'),{sha}=require('./common.cjs'),assert=require('node:assert/strict');
const here=__dirname;const panel=require('./out/panel.json'),lock=require('./out/lock.json'),grid=C.grid(panel);
const dir=process.argv[2]||path.join(here,'out/first-attempt');let verified=0,complete=0,failures=0;
for(const [f,h] of Object.entries(lock.sources))assert.equal(sha(fs.readFileSync(path.join(here,f))),h);
for(let k=0;k<grid.length;k++){
 const f=path.join(dir,String(k).padStart(3,'0')+'.json');assert.ok(fs.existsSync(f+'.started'),'Missing first attempt '+k);const r=JSON.parse(fs.readFileSync(f));assert.deepEqual(r.c,grid[k]);if(!r.ok){failures++;continue;}
 complete++;const {i,j,swap,seedIndex}=r.c,a=panel.selected[i],b=panel.selected[j],own=a.variants[seedIndex?1:0],base=b.variants[seedIndex?0:1],other=seedIndex?[...base.slice(2),...base.slice(0,2)]:base,actual=G.rankPlans(own,other.map(m=>m.species))[0].order;
 assert.equal(actual,r.anchor);assert.ok(r.outcomes[r.anchor]);
 for(const p of Object.values(r.previews)){
  assert.equal(p.anchor,r.anchor);assert.ok(r.outcomes[p.order]);if(p.order!==r.anchor){
    assert.equal(p.reason,'confirmation-complete');assert.equal(p.games,36);assert.equal(p.deadline,false);assert.ok(R.acceptable(p.screenRows[p.order],p.screenRows[r.anchor],p.contexts.screen,.25));assert.ok(R.acceptable(p.confirmRows[p.order],p.confirmRows[r.anchor],p.contexts.confirm,.25));
  }
 }
 for(const [plan,record] of Object.entries(r.outcomes)){
  assert.deepEqual(record.steps[0].commands,swap?['team '+r.order,'team '+plan]:['team '+plan,'team '+r.order]);assert.equal(record.score,record.winner==='Focal'?1:record.winner==='Opponent'?0:.5);
  G.verify([own,other],r.seed,swap,record);verified++;
 }
}
console.log(JSON.stringify({native:lock.native,planned:grid.length,complete,failures,verifiedSavedNativeMatches:verified}));
