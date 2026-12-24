'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),C=require('./campaign.cjs');
const [version,dir]=process.argv.slice(2),{owner,publicLines}=C.runtime(version);let verified=0,failed=0;
const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
const expected=C.lock(path.resolve(__dirname,'../..'));assert.deepEqual(manifest.grid,expected.grid);
for(const [i,c] of C.grid.entries()){
 const f=path.join(dir,String(i).padStart(3,'0')+'.json');assert.ok(fs.existsSync(f+'.started'));const r=JSON.parse(fs.readFileSync(f));assert.deepEqual(r.c,c);if(!r.ok){failed++;continue;}
 assert.equal(r.native,owner.runtime.revision);C.verify(owner,c,C.actual(owner,c),r,publicLines);verified++;
}
console.log(JSON.stringify({version,native:owner.runtime.revision,planned:C.grid.length,verified,failed}));
