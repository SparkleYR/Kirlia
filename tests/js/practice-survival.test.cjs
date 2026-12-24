'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {owner}=require('../../tools/strategy_eval.cjs'),{createPosition}=require('../../tools/practice_native_position.cjs');
const {profile,replies,candidates,runPolicy}=require('../../tools/practice_survival_policy.cjs');
const {runPolicy:seed}=require('../../tools/recovery_actor_policy.cjs');
const {eligible,transport}=require('../../tools/practice_survival_bot.cjs');
const {parse}=require('../../tools/offline_arena.cjs'),{select}=require('../../tools/recovery_watch.cjs');
const {mkdtempSync,rmSync}=require('node:fs'),os=require('node:os'),path=require('node:path');
// Synthetic hazard, deliberately not a reconstruction of anyone's exact
// hit points, builds or RNG. Kirlia must compute both submitted choices.
function fixture(){
 const m=(species,ability,moves,extra={})=>({species,ability,moves,nature:'Modest',evs:{hp:2,spa:32,spe:32},...extra});
 const sheet=require('../../src/python/kirlia/resources/md-practice.json').sets.map(x=>m(x.name.toLowerCase(),x.ability,x.moves.map(s=>s.replace(/ /g,'').toLowerCase()),{item:x.item,nature:x.nature,evs:Object.fromEntries(['hp','atk','def','spa','spd','spe'].map((k,i)=>[k,x.points[i]]))}));
 const [mence,,boom,heat,prima]=sheet;
 const s={own:[{...mence,species:'salamencemega',ability:'aerilate'},boom],
  opponent:[m('sylveon','pixilate',['hypervoice','protect'],{item:'lifeorb'}),m('charizardmegay','drought',['heatwave','solarbeam','protect'])],
  bench:{own:[heat,prima],opponent:[]},allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:false}};
 const ledger={turn:2,field:{weather:{id:'sunnyday',remaining:[3,3]}},sides:{},pokemon:{own:{salamencemega:{hp:.35,active_turns:1},rillaboom:{hp:.35,active_turns:1}},
  opponent:{sylveon:{hp:1},charizardmegay:{hp:1}}}};
 return {joint:true,scenarios:[s],ledger};
}
function run(req,cap){const a=[];let calls=0;const opt={softMs:120000,remainingMsAtDispatch:120000,maxChoose:cap,onNode(){calls++;}};const first=seed(req,'recovery-seed',x=>a.push(x),opt);if(!eligible(req))return {a,calls,r:first};const r=runPolicy({...req,incumbent:first.actions[0].slate[0]},'survival-verify',x=>a.push(x),{...opt,maxChoose:cap-calls});return {a,calls,r};}
test('low-HP lead pair: actor first, native joint mitigation only after both matched horizons',()=>{
 const {a,calls}=run(fixture(),480);
 assert.deepEqual(a.map(x=>x.stage),['public-actor','survival-grid']);assert.ok(calls<=480);
 const first=a[0].actions[0].slate[0],next=a[1].actions[0].slate[0],z=a[1].progress;
 assert.deepEqual(first.map(x=>x.move),['tailwind','woodhammer']);assert.equal(first[1].target,'sylveon');
 assert.deepEqual(a[1].actions[0].compared_against,first);assert.equal(next[0].move,'hypervoice');assert.equal(next[1].switch_to,'heatran');
 assert.ok(z.baseline_unanswered_double>0);assert.equal(z.alternative_unanswered_double,0);assert.ok(z.root_delta>0&&z.follow_delta>0);
});
test('bounded reply portfolio includes both spread users and a guard + attack; no shortlisting away either threatened physical slot',()=>{
 const r=fixture(),b=createPosition(owner,r.scenarios[0],r.ledger);
 try{const f=profile(b,1),o=profile(b,0);
  assert.ok(replies(f).some(c=>f.parts(c).every(x=>x.spread)));assert.ok(replies(f).some(c=>f.parts(c).some(x=>x.guard)&&f.parts(c).some(x=>x.attack)));
  const rows=candidates(o,'move 3, move 3 1');
  for(const j of [0,1])assert.ok(rows.some(c=>o.parts(c)[j].pivot&&o.parts(c)[1-j].attack));
  assert.ok(rows.some(c=>o.parts(c)[0].guard&&o.parts(c)[1].attack));assert.ok(rows.every(c=>o.legal.includes(c)));
 }finally{b.destroy();}
});
test('partial native grid, unsupported world, or late-game request cannot replace the actor',()=>{
 const low=run(fixture(),5);assert.equal(low.calls,5);assert.equal(low.a.length,1);assert.equal(low.a[0].stage,'public-actor');
 for(const kind of ['unsupported','late']){const r=fixture();if(kind==='late')r.ledger.turn=6;else r.verification_unsupported=true;
  const z=run(r,480);assert.equal(z.a.length,1);assert.equal(z.calls,2);}
});
test('no-input challenger is explicit; ordinary watch keeps the measured unchanged public actor',()=>{
 const dir=mkdtempSync(path.join(os.tmpdir(),'kirlia-survival-launch-'));
 try{const opt=parse(select('survival',dir,new Date(0),1234)),base=parse(select('watch',dir,new Date(0),1234));
  assert.equal(opt['survival-challenger'],true);assert.equal(opt['self-play'],true);assert.equal(opt['bot-side'],'trainer');assert.equal(base.actor,true);assert.equal(base['survival-challenger'],undefined);
  assert.throws(()=>parse(['--actor','--survival-challenger']),/single/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('a verifier retirement cannot retire the essential actor or spend the next turn on cold startup',async()=>{
 let rev=0,essential=0,aux=0;
 const health={available:true},tele={},src=[{move:'tailwind'}],mapped='actor choice';
 const base={invalidate(r){rev=r;},isCurrent(r){return r===rev;},async decide(o){essential++;
  const e={choice:mapped,state_revision:rev,incumbent:{actions:[{slate:[src]}],complete:true,stage:'public-actor'}};
  o.onIncumbent(e);return {choice:mapped,incumbent:e.incumbent,stale:false,nodes_observed_at_cutoff:2,timed_out:false};}};
 const verifier={invalidate(){},isCurrent:r=>r===rev,async decide(o){aux++;assert.deepEqual(o.request.incumbent,src);
  assert.equal(o.arm,'survival-verify');assert.equal(o.options.maxChoose,478);assert.equal(o.deadlineAt,deadline-300);
  return {reason:'timeout',timed_out:true,termination_requested:true,nodes_observed_at_cutoff:37,node_count_lower_bound:true};}};
 const d=transport(base,verifier,health,tele),deadline=performance.now()+3000;
 for(let k=1;k<=2;k++){d.invalidate(k);const seen=[];const out=await d.decide({request:fixture(),stateRevision:k,deadlineAt:deadline,
  options:{maxChoose:480},map:()=>mapped,onIncumbent:e=>seen.push(e.choice)});
  assert.deepEqual(seen,[mapped]);assert.equal(out.choice,mapped);assert.equal(out.timed_out,false);assert.equal(out.nodes_observed_at_cutoff,k===1?39:2);}
 assert.equal(essential,2);assert.equal(aux,1);assert.equal(health.available,false);assert.equal(tele.survival_exit,'verifier parked');
});
test('a stale or different actor anchor cannot authorize a survival override',async()=>{
 const base=[{move:'tailwind'}],other=[{move:'protect'}],cmd='actor',challenger='other';
 for(const mode of ['wrong anchor','stale']){
  let rev=5;const life={invalidate(){},isCurrent:r=>r===rev};let accepted=[];
  const seed={...life,async decide(o){o.onIncumbent({choice:cmd});return {choice:cmd,incumbent:{complete:true,actions:[{slate:[base]}]},nodes_observed_at_cutoff:2};}};
  const verify={...life,async decide(o){if(mode==='stale')rev++;const raw=[{slate:[other],compared_against:mode==='stale'?base:other}];
   assert.equal(o.map(raw),null);return {nodes_observed_at_cutoff:3,reason:'complete'};}};
  const d=transport(seed,verify,{available:true},{}),r=await d.decide({request:fixture(),stateRevision:5,deadlineAt:performance.now()+3000,options:{maxChoose:480},
   map:raw=>raw[0].slate[0]===base?cmd:challenger,onIncumbent:e=>accepted.push(e.choice)});
  assert.deepEqual(accepted,[cmd]);assert.equal(!!r.stale,mode==='stale');}
});
test('real verifier worker can stall and be killed while next turn still uses the original real actor worker',async()=>{
 const {ClockWatchdog}=require('../../tools/clock_watchdog.cjs'),fs=require('node:fs');
 const dir=mkdtempSync(path.join(os.tmpdir(),'kirlia-survival-workers-')),modulePath=path.join(dir,'controlled.cjs');
 fs.writeFileSync(modulePath,`exports.runPolicy=(r,arm,emit,opt)=>{opt.onNode();if(arm==='survival-verify'){Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,30000);return {complete:false};}return {complete:true,stage:'public-actor',actions:[{slate:[[{move:'protect'}]]}]};};`);
 const a=new ClockWatchdog({policyModule:modulePath}),v=new ClockWatchdog({policyModule:modulePath}),tele={},health={available:true};
 try{await Promise.all([a.warm(),v.warm()]);const d=transport(a,v,health,tele),commands=[];
  for(let revision=1;revision<=2;revision++){
   d.invalidate(revision);const t=performance.now(),r=await d.decide({request:fixture(),arm:'recovery-seed',options:{maxChoose:480},stateRevision:revision,deadlineAt:t+2000,decisionStartedAt:t,legal:['actor','fallback'],fallback:'fallback',map:()=> 'actor',onIncumbent:e=>commands.push(e.choice)});
   assert.equal(r.choice,'actor');assert.equal(r.worker_cold,false);assert.equal(r.worker_generation,1);assert.equal(r.timed_out,false);
   if(revision===1){assert.equal(tele.survival_timeout,true);assert.equal(r.nodes_observed_at_cutoff,2);}
  }
  assert.equal(a.terminationsRequested,0);assert.equal(v.terminationsRequested,1);assert.deepEqual(commands,['actor','actor']);
 }finally{await Promise.all([a.close(),v.close()]);rmSync(dir,{recursive:true,force:true});}
});
test('raising evaluation alone is not mitigation: no broad single-faint override, no transfer of double loss to another reply, no ban on even trades',()=>{
 const {mitigates}=require('../../tools/practice_survival_policy.cjs'),o=(own,foe)=>({own,foe});
 assert.equal(mitigates([o(1,0)],[o(0,0)]),false);
 assert.equal(mitigates([o(2,2)],[o(0,0)]),false);
 assert.equal(mitigates([o(2,0),o(0,0)],[o(0,0),o(2,0)]),false);
 assert.equal(mitigates([o(2,0),o(0,0)],[o(2,2),o(1,0)]),false);
 assert.equal(mitigates([o(2,1),o(1,0)],[o(1,0),o(1,0)]),true);
});
test('opposing Tailwind is paired with a damaging partner response; preserving both leads must not unnecessarily allow that setup',()=>{
 const req=fixture(),s=req.scenarios[0],mk=(species,ability,moves)=>({species,ability,moves,nature:'Modest',evs:{hp:2,spa:32,spe:32}});
 s.opponent=[mk('pelipper','drizzle',['hurricane','protect','tailwind','weatherball']),mk('archaludon','stamina',['aurasphere','dracometeor','electroshot','flashcannon'])];
 req.ledger.pokemon.opponent={pelipper:{hp:1},archaludon:{hp:1}};req.ledger.field={weather:{id:'raindance',remaining:[3,3]}};
 const b=createPosition(owner,s,req.ledger);
 try{const opp=profile(b,1);assert.ok(replies(opp).some(c=>opp.parts(c)[0].tempo&&opp.parts(c)[1].attack));
 }finally{b.destroy();}
 const {mitigates}=require('../../tools/practice_survival_policy.cjs');
 const original=[{own:2,foe:0},{own:1,foe:1,newTempo:[]}],pivot=[{own:0,foe:0},{own:0,foe:0,newTempo:['tailwind']}];
 assert.equal(mitigates(original,pivot),false);
 // If speed control already occurred for both options, it is not a concession.
 assert.equal(mitigates([original[0],{...original[1],newTempo:['tailwind']}],pivot),true);
});
