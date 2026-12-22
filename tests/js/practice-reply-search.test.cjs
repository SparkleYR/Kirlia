'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runPolicy,replies,usable,classes}=require('../../tools/practice_reply_search.cjs');
const {owner,sim,realCommand}=require('../../tools/strategy_eval.cjs');
const {createPosition}=require('../../src/python/kirlia/simulator/live-model.cjs');
const mon=(species,moves,extra={})=>({species,moves,...extra});
const scenario={own:[mon('rillaboom',['woodhammer','grassyglide','protect'],{ability:'grassysurge'}),mon('heatran',['protect','heatwave'])],
 opponent:[mon('froslass',['blizzard','protect'],{item:'froslassite',ability:'snowcloak'}),mon('sneasler',['fakeout','direclaw','protect'])],
 bench:{own:[mon('milotic',['protect','scald'])],opponent:[mon('garchomp',['protect','dragonclaw'])]},
 known_four:{own:true,opponent:true},allow_mega:{own:false,opponent:true},use_actor:true};
function field(age=0){
 return {turn:2,field:{terrain:{id:'grassyterrain',remaining:[3,3]}},
  pokemon:{own:{rillaboom:{hp:.12,active_turns:1}},opponent:{froslass:{hp:.92,active_turns:1},sneasler:{active_turns:age}}}};
}
test('paired transformation and entry/guard/switch alternatives are retained and use native transitions',()=>{
 const b=createPosition(owner,scenario,field());const work=[];
 try{
  const legal=usable(b,1,scenario),selected=replies(b,legal);
  assert.ok(selected.every(c=>legal.includes(c)),selected);
  const mega=selected.find(c=>c.includes(' mega')&&selected.includes(c.replace(/ mega(?:x|y)?(?=,|$)/g,'')));
  assert.ok(mega,selected);
  const tags=new Set(selected.flatMap(c=>[...classes(b,1,c)]));
  for(const t of ['mega','fresh-fakeout','guard','positioning'])assert.ok(tags.has(t),t+': '+selected);
  const attack=usable(b,0,scenario).find(c=>c.startsWith('move 1 1')&&c.endsWith(', move 1'));
  assert.ok(attack);
  for(const c of [mega,mega.replace(/ mega(?:x|y)?(?=,|$)/g,'')]){
   b.prng=new sim.PRNG([41,51,63,71]);work.push(owner.advanceBattle(b,[attack,c]));
  }
  assert.ok(work[0].log.slice(b.log.length).some(l=>l.startsWith('|-mega|')&&l.includes('Froslass')));
  assert.ok(work[0].log.slice(b.log.length).some(l=>l.startsWith('|-weather|Snow')));
  assert.ok(!work[1].log.slice(b.log.length).some(l=>l.startsWith('|-mega|')));
 }finally{for(const w of work)w.destroy();b.destroy();}
 const old=createPosition(owner,scenario,field(1));
 try{const ls=usable(old,1,scenario);assert.ok(ls.every(c=>!c.split(',')[1]?.trim().startsWith('move 1 ')));}
 finally{old.destroy();}
});
test('bounded progressive stages use common legal candidates, include ordinary and priority, and charge preparation',()=>{
 const req={scenarios:[scenario],ledger:field(),joint:true,depth:1},rows=[];
 let observed=0;
 const result=runPolicy(req,'staged',r=>rows.push(r),{onNode:()=>observed++});
 assert.equal(result.complete,true,result.reason);assert.equal(result.nodes,observed);
 assert.deepEqual(rows.map(r=>r.stage),['actor','screened','refined']);
 for(const b of result.stats.completed_batches)assert.equal(b.total_cells,b.candidates*b.cells_per_candidate);
 const tags=new Set(result.stats.candidate_classes.flat());
 assert.ok(tags.has('ordinary'));assert.ok(tags.has('priority'));
 const b=createPosition(owner,scenario,field());
 try{assert.ok(rows.every(r=>owner.legal(b,0).includes(realCommand(b.p1,r.actions))));}
 finally{b.destroy();}
 const small=[];let limited=0;
 const stop=runPolicy(req,'staged',r=>small.push(r),{maxChoose:rows[0].nodes+1,onNode:()=>limited++});
 assert.equal(stop.complete,false);assert.equal(stop.reason,'budget');assert.equal(stop.nodes,limited);
 assert.deepEqual(small.map(r=>r.stage),['actor']);assert.deepEqual(stop.actions,rows[0].actions);
});
test('do not erase the only native legal move just because its effect will fail',()=>{
 const sc={own:[mon('milotic',['protect'])],opponent:[mon('sneasler',['fakeout'])]};
 const b=createPosition(owner,sc,{turn:3,pokemon:{opponent:{sneasler:{active_turns:2}}}});
 try{const offered=usable(b,1,sc);assert.ok(offered.length);assert.ok(offered.every(c=>owner.legal(b,1).includes(c)));}
 finally{b.destroy();}
});
test('native first turn resolves Mega and Snow Warning before the priority hit, reducing real damage',()=>{
 const s={own:[mon('rillaboom',['grassyglide'],{ability:'grassysurge',nature:'Adamant',evs:{atk:32,hp:32,spe:2}})],
  opponent:[mon('froslass',['shadowball'],{item:'froslassite',ability:'snowcloak'})],allow_mega:{own:false,opponent:true}};
 const base=createPosition(owner,s,{turn:1,field:{terrain:{id:'grassyterrain',remaining:[5,5]}}});
 const seen=[];
 try{
  for(const mega of [false,true]){
   const cmd=owner.legal(base,1).find(x=>x.startsWith('move 1 1')&&x.includes('mega')===mega);
   const own=owner.legal(base,0).find(x=>x.startsWith('move 1 1'));
   assert.ok(cmd&&own);base.prng=new sim.PRNG([11,47,83,13]);
   const b=owner.advanceBattle(base,[own,cmd]);
   try{
    const events=b.log.slice(base.log.length);
    const m=events.findIndex(x=>x.startsWith('|-mega|p2a:'));
    const snow=events.findIndex(x=>x.startsWith('|-weather|Snow'));
    const use=events.findIndex(x=>x.startsWith('|move|p1a:')&&x.includes('Grassy Glide'));
    const hit=events.findIndex(x=>x.startsWith('|-damage|p2a:')&&x.includes('/'));
    assert.ok(use>=0&&hit>use);
    if(mega)assert.ok(m>=0&&snow>=0&&m<use&&snow<use);
    else{assert.equal(m,-1);assert.equal(snow,-1);}
    seen.push(b.p2.active[0].hp/b.p2.active[0].maxhp);
   }finally{b.destroy();}
  }
  assert.ok(seen[1]>seen[0],seen);
 }finally{base.destroy();}
});
test('lean caps grid, retains key reply classes, reuses completed cells and respects native budget',()=>{
 const req={scenarios:[scenario],ledger:field(),joint:true,depth:1},rows=[];
 const result=require('../../tools/practice_lean_reply_search.cjs').runPolicy(req,'staged',r=>rows.push(r));
 assert.ok(result.complete,result.reason);assert.deepEqual(rows.map(r=>r.stage),['actor','screened','refined']);
 assert.equal(result.stats.profile,'lean');
 const tags=new Set(result.stats.reply_classes.flat(2));
 for(const t of ['mega','fresh-fakeout','guard','positioning'])assert.ok(tags.has(t),t);
 const batches=result.stats.completed_batches;
 assert.ok(batches[0].candidates<=3);assert.ok(batches[1].candidates<=6);
 assert.ok(batches.every(x=>x.cells_per_candidate<=5&&x.total_cells===x.candidates*x.cells_per_candidate));
 assert.equal(batches[1].new_transitions,batches[1].total_cells-batches[0].total_cells);
 let charged=0,emitted=[];
 const stopped=require('../../tools/practice_lean_reply_search.cjs').runPolicy(req,'staged',r=>emitted.push(r),{maxChoose:rows[0].nodes+1,onNode:()=>charged++});
 assert.equal(stopped.reason,'budget');assert.equal(stopped.nodes,charged);
 assert.deepEqual(emitted.map(r=>r.stage),['actor']);
});
