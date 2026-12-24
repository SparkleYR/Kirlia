'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {render}=require('./page.cjs'),{run,options}=require('./arena.cjs');
test('CLI allows only own new match; no URL, foreign state, user-selected service, upload or file source',()=>{
 for(const args of [['--trace','live.json'],['--listen','3000'],['--url','https://example.test'],['battle.json'],['--seed','65536'],['--pace-ms','-1'],['--seed','11','--seed','12']])assert.throws(()=>options(args));
 assert.deepEqual(options(['--play','--seed','0','--pace-ms','0','--open','--garchomp-example']),{play:true,open:true,seed:0,paceMs:0,example:true});
});
test('passive page: escaped and source-separated, no form/script/buttons/external assets; final page stops refresh',()=>{
 const s={turn:2,phase:'move',revision:3,analysis:{headline:'Heading',confirmed:['Seen'],possible:['Conditional'],ruledOut:['Requires ability'],unknown:['Opponent stats not revealed.'],damage:[{label:'Strikes',min:0,max:25.52,note:'Conditional on set'}],speed:[{label:'Garchomp',min:151,max:151,note:'Sampled'}]},own:[{name:'<img src=x onerror="eval()">',hp:'50/100'}]};
 const h=render(s);assert.match(h,/What can happen/);assert.match(h,/Ruled out on these conditions/);assert.match(h,/Still unknown/);assert.match(h,/0–25.5%/);assert.match(h,/refresh/);assert.match(h,/&lt;img/);
 assert.doesNotMatch(h,/<(?:script|button|input|iframe|form|img|link)\b/i);
 for(const phase of ['complete','quit','error'])assert.doesNotMatch(render({...s,phase}),/http-equiv="refresh"/);
});
function temp(t){const d=fs.mkdtempSync(path.join(os.tmpdir(),'kirlia-owned-ui-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;}
const opt=(...rest)=>options(['--seed','121','--garchomp-example','--pace-ms','0',...rest]);
test('true local simulated game: selected Garchomp base then confirmed Mega Z; exact public-only independent replay, both replacements and completion',async t=>{
 const dir=temp(t),frames=[],analyses=[];const result=await run(opt(),{dir,print:()=>{},onPage(frame){frames.push(frame);},analyze(ctx){
 assert.deepEqual(Object.keys(ctx).sort(),['ownRegistration','ownRequest','owner','publicLines','seat']);assert.equal(ctx.seat,0);
 assert.equal(ctx.ownRegistration.length,6);assert.ok(ctx.ownRequest.side.pokemon.length>=4);
 assert.equal(ctx.ownRequest.side.id,'p1');assert.equal(ctx.owner.battle==null,true);
 assert.ok(ctx.publicLines.every(s=>!/^\|(?:split|request|choice)\|/.test(s)));analyses.push(ctx.publicLines.length);return {headline:'Public-only control.'};
 }});
 assert.equal(result.complete,true);assert.equal(result.unavailable,0);assert.ok(analyses.length>3);assert.deepEqual([frames[0].phase,frames.at(-1).phase],['initializing','complete']);
 assert.ok(frames.some(f=>f.phase==='wait'));assert.ok(frames.some(f=>f.phase==='switch'));
 for(let j=0;j<frames.length;j++){if(!frames[j].pending)continue;assert.ok(!frames[j].analysis);assert.equal(frames[j+1].phase,frames[j].phase);assert.equal(frames[j+1].turn,frames[j].turn);}
 const move1=frames.find(f=>f.phase==='move');assert.equal(move1.foe[0].name,'Garchomp');assert.ok(frames.some(f=>f.foe?.some(p=>p.name==='Garchomp-Mega-Z')));
 const log=JSON.parse(fs.readFileSync(result.log));assert.deepEqual(Object.keys(log).sort(),['complete','native_revision','public_lines','public_transcript_sha256','schema','source','turns','winner']);
 assert.equal(log.public_transcript_sha256,crypto.createHash('sha256').update(JSON.stringify(log.public_lines)).digest('hex'));assert.doesNotMatch(log.public_lines.join('\n'),/^\|(?:choice|split|request)\|/m);
 assert.doesNotMatch(fs.readFileSync(result.page,'utf8'),/http-equiv="refresh"/);
});
test('student chooses actual native preview/turns; real turns advance and export only on completion',async t=>{
 const dir=temp(t),prompts=[];const r=await run(opt('--play'),{dir,print:()=>{},analyze:()=>({headline:'Control.'}),ask:async p=>{prompts.push(p);return p.startsWith('Choose four')?'1234':'1';}});
 assert.equal(r.complete,true);assert.ok(r.turns>0);assert.ok(prompts.some(p=>p.startsWith('Enter number')));assert.ok(fs.existsSync(r.log));
});
test('own simulator continues if a phase cannot be assessed; student quit exports nothing',async t=>{
 const dir=temp(t),frames=[];const r=await run(opt('--play'),{dir,print:()=>{},analyze:()=>{throw Error('Control failure');},ask:async()=>null,onPage:f=>frames.push(f)});
 assert.equal(r.complete,false);assert.equal(r.unavailable,1);assert.equal(r.log,null);assert.equal(frames.at(-1).phase,'quit');assert.match(frames.find(f=>f.phase==='teampreview'&&!f.pending).analysis.unknown[0],/No claims/);assert.ok(!fs.existsSync(path.join(dir,'battle-public.json')));
});
test('portable example requires a complete verified run and cannot request any battle state',()=>{
 const {playback}=require('./completed-example.cjs');
 assert.throws(()=>playback([{phase:'move',turn:1}]));assert.throws(()=>playback([{phase:'complete',exported:false}]));
 const page=playback([{phase:'move',turn:1},{phase:'complete',exported:true}]);assert.match(page,/Recorded simulation/);assert.match(page,/sha256-/);assert.doesNotMatch(page,/\bfetch\(|XMLHttpRequest|WebSocket|<iframe|<button/i);assert.equal((page.match(/<main /g)||[]).length,2);
});
test('Garchomp opening labels ranked and registration populations separately, not item or Mega odds',()=>{
 const {context}=require('./panels.cjs');const b={six:{p2:['Garchomp']},active:{p2a:{species:'Garchomp'}}};
 const c=context(b,'move',['|turn|1']);assert.match(c.ladder,/Garchompite Z 27.8%/);assert.match(c.tournament,/Garchompite Z 118\/321/);
 for(const lines of [['|move|p1a: Student|Protect|p1a: Student'],['|-item|p2a: Garchomp|Choice Scarf'],['|-mega|p2b: Charizard|Charizard|Charizardite Y']])assert.equal(context(b,'move',lines),null);
 assert.equal(context(b,'wait',[]),null);assert.equal(context({six:{p2:[]},active:{}},'teampreview',[]),null);
});
test('playback JS advances all nine states in order without any external access; reduced motion retains readable frames',()=>{
 const vm=require('node:vm'),{playback}=require('./completed-example.cjs');
 const states=[{phase:'teampreview'},...Array.from({length:7},(_,i)=>({phase:i===3?'switch':'move'})),{phase:'complete',exported:true}];
 const html=playback(states),code=html.match(/<script>([\s\S]*?)<\/script>/)[1],hash=crypto.createHash('sha256').update(code).digest('base64');assert.ok(html.includes(hash));
 for(const reduced of [false,true]){const fs=states.map(s=>({dataset:{phase:s.phase},hidden:false}));let next;
 vm.runInNewContext(code,{document:{querySelectorAll:()=>fs},window:{scrollTo(){}},matchMedia:()=>({matches:reduced}),setTimeout:cb=>{next=cb;}});
 if(reduced)assert.ok(fs.every(f=>!f.hidden));else {const rev=[];for(;;){assert.equal(fs.filter(f=>!f.hidden).length,1);rev.push(fs.findIndex(f=>!f.hidden));if(!next)break;const f=next;next=null;f();}assert.deepEqual(rev,states.map((_,i)=>i));}}
});
