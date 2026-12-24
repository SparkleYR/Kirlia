'use strict';
// Optional smoke for integration's actual read-only public observer. Synthetic
// evidence only, not an inferred registered player set. Candidate paths
// explicit; no stable app import or wiring.
const path=require('node:path'),assert=require('node:assert/strict');
const {load,OLD,CANDIDATE}=require('./runtime.cjs'),{setup,full,primer,support,host,fish}=require('./diagnostic.cjs');
const ID=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const [oldPath,nextPath,enginePath]=process.argv.slice(2),analyze=require(path.resolve(enginePath)).analyze;
function run(runtimePath,revision){
 const owner=load(runtimePath,revision),ours=full(primer,support),foe=full(host,fish),b=setup(owner,[ours,foe]);
 const publicLines=()=>require(path.resolve(runtimePath,'dist/sim/battle.js')).extractChannelMessages(b.log.join('\n'),[0])[0].filter(l=>l&&l!=='|'&&!l.startsWith('|t:|'));
 try{
  // Exact source-backed synthetic candidate only to isolate observer mechanics;
  // no actual engine is granted an unobserved opponent's registration.
  const prior={species:Object.fromEntries([host,fish].map(x=>[ID(x.species),{total:1,sets:[{species:x.species,item:x.item,ability:x.ability,nature:x.nature,moves:x.moves,formOnMega:null,sp:x.evs,count:1,events:{fixture:1}}]}]))};
  const o=analyze({publicLines:publicLines(),ownRegistration:ours,ownRequest:structuredClone(b.p1.activeRequest),seat:0,prior,owner});
  assert.ok(!o.damage.some(d=>d.actor==='tatsugiri'||d.target==='tatsugiri'));assert.ok(!o.speed.some(d=>d.actor==='tatsugiri'));
  const hit=o.damage.find(d=>d.actor==='primarina'&&d.target==='dondozo'&&d.move==='hypervoice');assert.ok(hit,JSON.stringify({o}));
  const range={min:hit.min,max:hit.max,label:hit.label,note:hit.note};
  return {revision,range,confirmed:o.confirmed,ruledOut:o.ruledOut,coverage:o.coverage,hostMaxHP:b.p2.active[0].maxhp};
 }finally{b.destroy();}
}
const a=run(oldPath,OLD),b=run(nextPath,CANDIDATE);assert.ok(b.range.max>a.range.max,JSON.stringify({a,b}));console.log(JSON.stringify({old:a,new:b},null,2));
