'use strict';
// Post-campaign *wiring* control selected because the complete hypothetical
// race was already observed to accept this plan; not another outcome sample.
const assert=require('node:assert/strict'),{PreviewController}=require('./progressive.cjs'),p=require('./out/panel.json'),lock=require('./out/lock.json');
async function check(){
 const own=p.selected[0].variants[1],base=p.selected[2].variants[0],other=[...base.slice(2),...base.slice(0,2)],events=[],controller=new PreviewController({publish:x=>events.push(x)});
 try{const r=controller.begin({ownTeam:own,foeSpecies:other.map(m=>m.species),trainingHash:lock.sources['out/training.json']},123,18000);
 assert.equal(r.initial.order,'5613');const final=await r.done;
 if(final.stage==='refined'){assert.equal(final.order,'3456');assert.ok(final.elapsedMs<18000);}else assert.equal(final.order,r.initial.order);
 console.log(JSON.stringify({scope:'selected observed-case wiring control, no new match outcome',events}));
 }finally{controller.close();}
}
if(require.main===module)check().catch(e=>{console.error(e.stack);process.exitCode=1;});
