'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const N=require('../arena.cjs'),U=require('../runtime.cjs');
for(const mirror of [false,true])test('owned actual next viewer completes directed Imprison retry without revealing the other actor’s private update, mirror '+mirror,async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kirlia-visible-request-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const frames=[],prints=[];
 const r=await N.run({...N.options(['--imprison-example','--experimental-actor','--pace-ms','0']),imprisonMirror:mirror},{dir,print:x=>prints.push(x),onPage:x=>frames.push(x)});
 assert.equal(r.complete,true);assert.equal(r.unavailable,0);assert.equal(r.retryStats.ownUpdates[mirror?1:0],1);
 const log=JSON.parse(fs.readFileSync(r.log,'utf8'));assert.equal(log.native_revision,U.PIN);assert.equal(log.schema,'kirlia-meta-next-public-2');assert.ok(log.public_lines.some(l=>l.includes('|Imprison|')));
 assert.ok(!log.public_lines.some(l=>/^\|(?:split|request|sideupdate|error|choice)\|/.test(l)));assert.ok(!('retryStats'in log));
 const notices=frames.filter(x=>x.message?.includes('Your native choice request changed'));
 if(mirror)assert.equal(notices.length,0);else{assert.equal(notices.length,2);assert.equal(notices[0].pending,true);assert.equal(notices[1].pending,undefined);assert.equal(notices[0].turn,notices[1].turn);assert.ok(!notices[0].analysis);}
 assert.ok(r.actorStats.computed>0);
 t.diagnostic('transcript independently verified, turns='+r.turns+', actor='+r.actorStats.computed+'/'+r.actorStats.decisions+', restricted request seat='+(mirror?'p2':'p1'));
});
