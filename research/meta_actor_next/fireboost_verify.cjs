'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),C=require('./campaign_fireboost.cjs');
const dir=process.argv[2],{owner,publicLines}=C.runtime('corrected');let verified=0;
for(const [i,c] of C.grid.entries()){const f=path.join(dir,String(i).padStart(3,'0')+'.json');assert.ok(fs.existsSync(f+'.started'));const r=JSON.parse(fs.readFileSync(f));assert.deepEqual(r.c,c);assert.equal(r.ok,true);assert.equal(r.native,owner.runtime.revision);C.verify(owner,c,C.actual(owner,c),r,publicLines);verified++;}
console.log(JSON.stringify({native:owner.runtime.revision,planned:C.grid.length,verified,failed:C.grid.length-verified}));
