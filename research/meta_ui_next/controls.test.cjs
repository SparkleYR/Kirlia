'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const N=require('./arena.cjs'),U=require('./runtime.cjs'),A=require('../../tools/offline_arena.cjs'),{Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs'),{summarize}=require('./marginal_panel.cjs'),{render}=require('./page.cjs'),{reserveSupport}=require('../reserve_support/support.cjs');
function temp(t){const d=fs.mkdtempSync(path.join(os.tmpdir(),'kirlia-practice-7aa-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;}
const play=(...x)=>N.options(['--seed','121','--pace-ms','0',...x]);
test('only new owned local matches; old and corrected native paths remain incompatible by design',()=>{
 for(const a of [['--trace','anything'],['--url','https://example.test'],['--listen','123'],['--garchomp-example','--commander-example']])assert.throws(()=>N.options(a));assert.ok(N.options(['--commander-example']).commander);
 const old=A.runtime(),n=U.runtime();assert.equal(old.runtime.revision,'362d3972f02ecc7a1cf69de7d4415e37754202df');assert.equal(n.runtime.revision,U.PIN);assert.throws(()=>new Simulator(U.DIR,A.FORMAT),/revision mismatch/);
 const teams=N.fixture(old,121,true,false).teams,b=new old.sim.Battle({formatid:A.FORMAT,p1:{name:'X',team:teams[0]},p2:{name:'Y',team:teams[1]},seed:[1,2,3,4],send(){}});
 try{assert.throws(()=>U.publicLines(b),/Mixed native runtime/);}finally{b.destroy();}
});
test('source-labelled marginal sidecar shows at most three conditionally material facts and compact reserve support; no controls or remote assets',()=>{
 const f=(slot,id,kind,pct)=>({slot,species:slot==='p2a'?'Species A':'Species B',label:id,evidence:'listed marginal; joint unknown',reportedPercent:pct,visibility:'unrevealed; listed marginal only',effect:'conditional only',conditional:{kind,condition:'<script>not executable</script>',range:{min:100,max:200}}});
 const m=summarize({phase:'turn',date:'2026-12-23',attribution:'Battle data provided by Pokémon Champions Battle Data (https://championsbattledata.com/), unofficial.',marginalFacts:[f('p2a','Scarf','intrinsic-speed-item',4),f('p2a','Nature','intrinsic-speed-nature',1),f('p2a','Item C','item-interaction',3),f('p2b','Claw','fractional-order',.2),f('p2b','bad','duration',NaN)]});
 assert.equal(m.rows.length,3);assert.ok(m.rows.some(r=>r.label.includes('Species A'))&&m.rows.some(r=>r.label.includes('Species B')));assert.ok(m.rows.every(r=>!r.label.includes('bad')));
 const h=render({phase:'move',marginal:m,reserve:{text:'2 unrevealed',confirmed:['Dondozo','Tatsugiri'],candidates:['A','B','C','D'],missing:2,status:'possible'}});
 assert.match(h,/Ranked marginal context/);assert.match(h,/Listed marginal; joint unknown/);assert.match(h,/not this opponent’s set, action, activation or joint-world probabilities/);assert.match(h,/Remaining 2 of: A, B, C, D/);assert.match(h,/&lt;script&gt;/);assert.doesNotMatch(h,/<(?:script|button|input|iframe|form|img|link)\b/i);
 assert.equal(summarize({phase:'replacement',marginalFacts:[]}),null);
});
function checkLog(r){
 assert.equal(r.complete,true);assert.equal(r.unavailable,0);const l=JSON.parse(fs.readFileSync(r.log));
 assert.equal(l.schema,'kirlia-meta-next-public-3');assert.equal(l.native_revision,U.PIN);assert.equal(l.sparring_policy,'basic-scripted-effects-v3');assert.equal(l.public_transcript_sha256,crypto.createHash('sha256').update(JSON.stringify(l.public_lines)).digest('hex'));
 assert.doesNotMatch(l.public_lines.join('\n'),/^\|(?:choice|request|split)\|/m);return l;
}
test('actual corrected Garchomp-Z whole game: current meta forecasts, separate marginals, native replay',async t=>{
 const frames=[],r=await N.run(play('--garchomp-example'),{dir:temp(t),onPage:f=>frames.push(f),print:()=>{}}),log=checkLog(r);
 assert.ok(log.public_lines.some(l=>l.startsWith('|detailschange|p2a: Garchomp|Garchomp-Mega-Z')));
 assert.ok(frames.some(f=>f.analysis?.speed?.some(x=>x.label.includes('Garchomp-Mega-Z'))));assert.ok(frames.some(f=>f.marginal?.rows?.length));
 for(const f of frames){assert.ok(!f.marginal||!f.pending&&f.phase==='move'&&f.marginal.rows.length<=3);if(f.pending)assert.ok(!f.analysis);}
 assert.equal(frames.at(-1).phase,'complete');assert.doesNotMatch(fs.readFileSync(r.page,'utf8'),/http-equiv="refresh"/);
});
test('real Commander whole game: swallowed identity not a separate hit target; reserve inference and full verified public replay',async t=>{
 const frames=[],r=await N.run(play('--commander-example'),{dir:temp(t),onPage:f=>frames.push(f),print:()=>{}}),log=checkLog(r);
 assert.ok(log.public_lines.some(l=>l.includes('|ability: Commander|')));const f=frames.find(x=>!x.pending&&x.phase==='move'&&x.foe?.some(p=>p.detail?.includes('Inside Dondozo')));
 assert.ok(f,'real linked state must be rendered');assert.ok(f.foe.find(x=>x.name==='Tatsugiri').detail.includes('no separate action or target'));
 assert.ok(f.analysis.ruledOut.some(x=>x.includes('Tatsugiri')&&x.includes('cannot act or be hit separately')));
 assert.ok(f.analysis.damage.some(x=>x.target==='dondozo'));assert.ok(!f.analysis.damage.some(x=>x.target?.startsWith('tatsugiri')||x.actor?.startsWith('tatsugiri')));
 assert.ok(f.reserve.confirmed.includes('Dondozo')&&f.reserve.confirmed.includes('Tatsugiri'));assert.equal(f.reserve.missing,2);assert.equal(f.reserve.candidates.length,4);
});
test('true owned student CLI, completion and quit with no stale claims',async t=>{
 const r=await N.run(play('--play','--commander-example'),{dir:temp(t),print:()=>{},ask:async p=>p.startsWith('Choose four')?'4516':'1',analyze:()=>({headline:'Wiring-only study.'})});assert.equal(r.complete,true);checkLog(r);
 const frames=[],q=await N.run(play('--play'),{dir:temp(t),print:()=>{},ask:async()=>null,onPage:x=>frames.push(x),analyze:()=>{throw Error('control');}});assert.equal(q.complete,false);assert.equal(q.log,null);assert.equal(q.unavailable,1);assert.equal(frames.at(-1).phase,'quit');assert.ok(!frames.at(-1).marginal);
});
test('actual experimental actor Watch and student modes use corrected public worker, no legacy actor runtime, complete independently replayed matches',async t=>{
 for(const student of [false,true]){
  const flags=['--commander-example','--experimental-actor',...(student?['--play']:[])],frames=[],r=await N.run(play(...flags),{dir:temp(t),print:()=>{},ask:async p=>p.startsWith('Choose four')?'4516':'1',onPage:f=>frames.push(f)});
  assert.equal(r.complete,true);assert.equal(r.unavailable,0);assert.ok(r.actorStats.decisions>0);assert.ok(r.actorStats.computed>0);assert.equal(r.actorStats.decisions,r.actorStats.computed+r.actorStats.fallbacks);
  const log=JSON.parse(fs.readFileSync(r.log));assert.equal(log.native_revision,U.PIN);assert.equal(log.sparring_policy,'experimental-direct-frozen-actor-effects-v3');assert.equal(log.actor_computed,r.actorStats.computed);
  assert.ok(frames.every(f=>f.experimentalActor&&f.sparring==='Experimental frozen move actor'));assert.match(fs.readFileSync(r.page,'utf8'),/Experimental frozen move actor on 7aa/);
  assert.doesNotMatch(log.public_lines.join('\n'),/^\|(?:split|request|choice)\|/m);
 }
});
