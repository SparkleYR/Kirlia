'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{EventEmitter}=require('node:events');
const U=require('../runtime.cjs'),A=require('../../../tools/offline_arena.cjs'),{arenaLegal}=require('../../../tools/recovery_menu.cjs'),P=require('./phase.cjs'),S=require('../scripted.cjs'),{boardState,policyBoard,consoleBoard}=require('../annotations.cjs'),{Controller}=require('../../meta_actor_next/worker-controller.cjs'),f=require('./imprison-fixture.json');
const o=U.runtime(),sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function fixture(seat,{overlap=true,revealed=false,active=true}={}){
 const t=f.teams.map(x=>o.sim.Teams.import(x));
 // First own slot no longer shares Protect, avoiding the already publicly
 // disabled first-slot case. The second-slot Protect is initially uncertain.
 t[0][0].moves[2]='Helping Hand';if(!overlap)t[1][4].moves[2]='Psychic';
 for(const team of t)assert.ok(o.team(team).valid);
 const teams=seat?[...t].reverse():t,b=new o.sim.Battle({formatid:U.FORMAT,p1:{name:'A',team:teams[0]},p2:{name:'B',team:teams[1]},seed:f.seed,send(){}});
 const send=(ours,theirs)=>{assert.ok(b.choose('p'+(seat+1),ours));assert.ok(b.choose('p'+(2-seat),theirs));};
 send('team 1234','team 5123');
 if(revealed){assert.ok(overlap);send('move 4, move 4','move 3, move 3');}
 if(active)send('move 4, move 4','move 2, move 3');
 return {b,teams,seat};
}
function actualProposal(x,i){const {b,teams}=x,lines=U.publicLines(b),legal=P.options(b,i).legal,{pub,swallowed}=boardState(o,lines,teams[i],i),fallback=S.choose(b,i,legal,policyBoard(pub,swallowed));return {owner:o,b,i,ownTeam:teams[i],publicLines:lines,legal,fallback,budgetMs:3000};}
for(const seat of [0,1]){
 test('both hidden overlapping-set twins offer identical raw menu and real student choices, seat '+seat,async t=>{
  const a=fixture(seat),b=fixture(seat,{overlap:false});try{
   const raw=P.options(a.b,seat),other=P.options(b.b,seat);
   assert.deepEqual(U.publicLines(a.b),U.publicLines(b.b));assert.deepEqual(raw,other);assert.ok(raw.legal.includes('move 4, move 4'));
   const leaky=arenaLegal(o,a.b,seat),control=arenaLegal(o,b.b,seat);
   assert.ok(!leaky.includes('move 4, move 4'));assert.ok(control.includes('move 4, move 4'));assert.ok(leaky.length<control.length);
   t.diagnostic('same visible inputs raw '+raw.legal.length+' / '+other.legal.length+'; historical authoritative probe '+leaky.length+' / '+control.length);
   const consoleText=async x=>{const text=[],{pub,swallowed}=boardState(o,U.publicLines(x.b),x.teams[seat],seat);const q=await A.human(x.b,seat,P.options(x.b,seat).legal,consoleBoard(pub,swallowed),async p=>{text.push(p);return null;},s=>text.push(s));assert.equal(q,null);return text;};
   assert.deepEqual(await consoleText(a),await consoleText(b));
   const guard=new Controller();try{const q=actualProposal(a,seat);assert.throws(()=>guard.choose({...q,legal:leaky,fallback:leaky[0]}),/own-request raw menu/);}finally{await guard.close();}
   // Product raw policy's prepared public sample + worker payload also must
   // be invariant. Ignore only revision/deadline bookkeeping.
   const sent=[];
   function fake(){const w=new EventEmitter();w.postMessage=q=>{sent.push(q);queueMicrotask(()=>w.emit('message',{revision:q.revision,nativeRevision:U.PIN,ok:false,reason:'probe control'}));};w.terminate=async()=>{};return w;}
   const ctrl=new Controller({worker:fake});try{await ctrl.choose(actualProposal(a,seat));await ctrl.choose(actualProposal(b,seat));}finally{await ctrl.close();}
   const strip=q=>{const {revision,deadlineAt,...r}=q;return r;};assert.deepEqual(strip(sent[0]),strip(sent[1]));
   // Independent passive explanation treats the twins identically (no actual
   // opponent Side or oracle menu), and the actual async worker selects from
   // equal visible input in both worlds.
   const {analyze}=require('../engine-next.cjs'),e=U.runtime(),read=x=>analyze({owner:e,publicLines:U.publicLines(x.b),ownRegistration:x.teams[seat],ownRequest:P.options(x.b,seat).request,seat}),stripMs=x=>{const {elapsedMs,...r}=x;return r;};
   assert.deepEqual(stripMs(read(a)),stripMs(read(b)));
   const real=new Controller();try{const da=await real.choose(actualProposal(a,seat)),db=await real.choose(actualProposal(b,seat));assert.equal(da.status,db.status);assert.equal(da.choice,db.choice);}finally{await real.close();}

  }finally{a.b.destroy();b.b.destroy();}
 });
 for(const revealed of [false,true])test('real unavailable '+(revealed?'revealed overlap':'hidden overlap')+' retry changes only acting own request, seat '+seat,async t=>{
  const x=fixture(seat,{revealed}),replay=fixture(seat,{revealed});const b=x.b,other=1-seat,seen=[],updates=[],initial=U.publicLines(b),ctrl=new Controller();let now=0;
  try{
   const r=await P.runPhase(b,{publicLines:U.publicLines,now:()=>now,isMetered:i=>i===seat,
    async propose({i,legal,retry,remainingMs}){
     seen.push({i,retry,remainingMs});
     if(i===other){now+=250;return {command:'move 4, move 3',chargedMs:0};}
     if(!retry){assert.ok(legal.includes('move 4, move 4'));now+=1100;return {command:'move 4, move 4',chargedMs:1100};}
     assert.ok(!legal.includes('move 4, move 4'));const q=actualProposal(x,seat);assert.deepEqual(q.legal,legal);
     // Real corrected worker re-ranks only the now-restrictive visible menu.
     const d=await ctrl.choose({...q,budgetMs:Math.min(3000,remainingMs)});
     assert.ok(legal.includes(d.choice));assert.ok(!d.choice.endsWith('move 4'));
     now+=Math.ceil(d.elapsedMs);return {command:d.choice,chargedMs:d.elapsedMs};
    },
    async onUnavailable({i,record,remainingMs}){
     assert.equal(i,seat);assert.ok(record.ownUnavailable);assert.equal(sha(U.publicLines(b)),sha(initial));assert.ok(record.menuAfter<record.menuBefore);
     const clone=o.clone(b);try{const original=P.options(b,i);P.applyVisibleRequest(clone,i,original.request);assert.deepEqual(P.options(clone,i),original);}finally{clone.destroy();}
     updates.push({i,record,remainingMs});now+=400;
    }});
   assert.equal(r.stopped,false);assert.equal(updates.length,1);assert.equal(P.MAX_UPDATES,1);
   assert.deepEqual(seen.map(x=>[x.i,x.retry]),[[0,0],[1,0],[seat,1]]);
   assert.equal(seen.find(x=>x.retry).remainingMs,seat===0?1250:1500);
   assert.equal(r.commands[other],'move 4, move 3');assert.equal(r.attempts.filter(x=>x.seat===other).length,1);
   assert.ok(r.attempts.find(x=>x.seat===seat&&!x.accepted)?.ownUnavailable);
   P.verifyPhase(replay.b,r,U.publicLines);assert.equal(sha(U.publicLines(replay.b)),sha(U.publicLines(b)));
   t.diagnostic('public-only own update '+updates[0].record.menuBefore+'→'+updates[0].record.menuAfter+'; one other-side accepted submission preserved; retry budget '+seen.find(x=>x.retry).remainingMs+'ms');
  }finally{b.destroy();replay.b.destroy();await ctrl.close();}
 });
 test('absent Imprison or absent shared Protect: initially same public menu, no unavailable update needed, seat '+seat,async()=>{
  for(const config of [{active:false,overlap:false},{active:true,overlap:false}]){
   const x=fixture(seat,config);try{
    const own=P.options(x.b,seat);assert.ok(own.legal.includes('move 4, move 4'));const r=P.submit(x.b,seat,'move 4, move 4',U.publicLines);assert.equal(r.accepted,true);
   }finally{x.b.destroy();}
  }
 });
}
test('raw target aliases: Commander passenger and empty/fainted target slots are raw distinct choices, never canonicalized',()=>{
 const {setup,full,primer,host,fish,support,second,ko}=require('../../native_migration/diagnostic.cjs');
 const b=setup(o,[full(primer,support),full(host,fish)]);
 try{const m=P.options(b,0).legal,oracle=arenaLegal(o,b,0);assert.ok(m.some(x=>/^move 2 2,/.test(x)));assert.ok(m.some(x=>/^move 2 1,/.test(x)));assert.ok(oracle.every(x=>m.includes(x)));}
 finally{b.destroy();}
 const x=setup(o,[full(primer,support),full(host,second)]);
 try{ko(x,[x.p2.active[1],...x.p2.pokemon.filter(m=>!m.isActive)]);x.makeRequest('move');const raw=P.options(x,0).legal,probe=arenaLegal(o,x,0);assert.ok(probe.every(c=>raw.includes(c)));assert.ok(raw.some(c=>/^move 2 2,/.test(c)));assert.ok(raw.some(c=>/^move 2 1,/.test(c)));}
 finally{x.destroy();}
});
