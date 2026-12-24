'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib');
const {owner,sim}=require('../../tools/strategy_eval.cjs');
const {FORMAT,team,board,publicLines,ruleCmd}=require('../../tools/offline_arena.cjs');
const {arenaLegal}=require('../../tools/recovery_menu.cjs');
const {selectReserve,before}=require('../../tools/practice_spread_reserve.cjs');
const {decide}=require('../../tools/recovery_decision.cjs');
const {actions}=require('../../tools/recovery_actions.cjs');
const regs=JSON.parse(zlib.gunzipSync(fs.readFileSync(require.resolve('../fixtures/competitive/md-progress-holdout-v1.json.gz')))).regs;
function position({fresh=false,seat=0,altHidden=false}={}){
 const ours=team(owner,require('../../src/python/kirlia/resources/md-practice.json').paste);
 const theirs=team(owner,regs.find(x=>x.id==='progress-2').team);
 if(altHidden){const r=theirs.find(x=>x.species==='Regidrago');r.item='Choice Scarf';r.nature='Quiet';r.evs={hp:32,atk:32,spe:2};}
 const teams=seat?[theirs,ours]:[ours,theirs];
 const b=new sim.Battle({formatid:FORMAT,seed:[947,287,7781,2],send(){},p1:{name:'p1',team:structuredClone(teams[0])},p2:{name:'p2',team:structuredClone(teams[1])}});
 const own=b.sides[seat],opp=b.sides[1-seat],take=(us,them)=>{const cmds=seat?[them,us]:[us,them];for(const [i,c] of cmds.entries())assert.ok(b.choose(b.sides[i].id,c),c);};
 take(fresh?'team 1425':'team 1245','team 6342');
 // Energy is NOT revealed in this control. Whimsicott establishes Tailwind;
 // Regidrago protects. An entry switch leaves Fake Out available next turn.
 take(fresh?'move 4 mega, switch 3':'move 4 mega, move 1 1','move 4, move 2');
 assert.equal(own.active[0].species.id,'salamencemega');assert.equal(opp.active[0].hp,opp.active[0].maxhp);assert.ok(opp.sideConditions.tailwind);
 const lines=publicLines(b),pub=board(lines),legal=arenaLegal(owner,b,seat);
 return {b,side:own,ownTeam:ours,pub,lines,legal,dex:b.dex,seat,take};
}
function pick(f,rows,base=rows[0],opts={}){assert.ok(rows.every(x=>f.legal.includes(x)),JSON.stringify({missing:rows.filter(x=>!f.legal.includes(x)),slot:f.side.active[1].species.id,moves:f.side.activeRequest.active[1].moves}));
 return selectReserve({...f,legal:rows,baseline:base,until:performance.now()+1000,...opts});}
for(const seat of [0,1])test('Tailwind + unobserved sheet-supported spread protects or pivots the threatened slot (seat '+seat+')',()=>{
 const f=position({seat});try{
  const bad='move 1 1, switch 3',immune='switch 4, move 2 2',protect='move 4, move 2 2';
  const result=pick(f,[bad,protect,immune]);assert.equal(result.threat,'dragonenergy');assert.equal(result.source,'public-sheet prior');
  // Existing successful guard from T1 makes repeating it less safe than the Fairy switch.
  assert.equal(result.choice,immune);assert.equal(result.changed,true);
  assert.equal(pick(f,[bad,protect]).choice,protect);
  f.take(result.choice,'move 1, move 1 2');
  assert.ok(!f.side.pokemon.find(m=>m.species.id==='salamencemega').fainted);
  assert.equal(f.side.active[0].species.id,'primarina');assert.ok(f.side.active[0].hp===f.side.active[0].maxhp);
 }finally{f.b.destroy();}
});
test('fresh Fake Out buys an attack; unavailable Fake Out does not receive flinch credit',()=>{
 for(const fresh of [true,false]){const f=position({fresh});try{
  const attack='move 1 1, move 1 1',guard='move 4, move 2 2';
  if(!fresh){assert.ok(!f.legal.includes(attack),'native menu disables second-turn Fake Out');
   assert.equal(pick(f,['move 1 1, switch 3',guard]).choice,guard);continue;}
  const r=pick(f,[attack,guard]);assert.equal(r.choice,attack);
  const bad='move 1 1, switch 3';assert.equal(pick(f,[bad,attack]).choice,attack);
  if(fresh){
   f.take(attack,'move 1, move 1 2');assert.ok(!f.side.active[0].fainted);assert.ok(publicLines(f.b).some(l=>l.includes('|cant|')&&l.includes('flinch')));
  }
 }finally{f.b.destroy();}}
});
test('equal brackets remain uncertain, and partial/late analysis never replaces the legal anchor',()=>{
 assert.equal(before(189,[189,189]),.5);assert.equal(before(189,[180,198],true),.5);
 const f=position();try{const rows=['move 1 1, switch 3','switch 4, move 2 2'];let calls=0;
  const r=pick(f,rows,rows[0],{until:3,clock:()=>++calls});assert.equal(r.choice,rows[0]);assert.equal(r.reason,'budget');
  assert.equal(pick(f,[rows[0]]).choice,rows[0]);
 }finally{f.b.destroy();}
});
test('two legal responses can retain an exposed sacrifice if partner secures progress; not a switch order',()=>{
 const f=position();try{
  // Lock both candidate rows to the same already-spent partner's attack or
  // switch. Neither can prevent this Dragon Energy, but only one can hit the
  // vulnerable Whimsicott. Do not discard progress to protect a bench piece.
  const clear='move 1 1, move 2 2',idle='move 1 1, switch 3';const r=pick(f,[clear,idle]);assert.equal(r.choice,clear);assert.equal(r.changed,false);
  f.take(clear,'move 1, move 1 2');const l=publicLines(f.b);assert.ok(l.some(x=>x.includes('|faint|')&&x.includes('Salamence')));
  assert.ok(l.some(x=>x.includes('|move|')&&x.includes('Flare Blitz')));
  const whim=f.b.sides[1].pokemon.find(x=>x.species.id==='whimsicott');
  assert.ok(whim.fainted||whim.hp===1&&!whim.item,'flame removes target or breaks Sash');
 }finally{f.b.destroy();}
});
test('reserve cannot displace a completed valid actor or be counted as native work',async()=>{
 const f=position(),revision=12,cmd='move 1 1, move 2 2',alt='switch 4, move 2 2';try{
  const w={invalidate(){},isCurrent:r=>r===revision,async decide(q){
   const raw=[{slate:[actions(f.side,cmd,f.pub)]}],mapped=q.map(raw);assert.equal(mapped,cmd);
   q.onIncumbent({choice:mapped,state_revision:revision,incumbent:{stage:'public-actor',accepted_at:performance.now()}});
   return {nodes_observed_at_cutoff:0};}};
  const z=await decide({b:f.b,i:f.seat,revision,ownTeam:f.ownTeam,legal:[cmd,alt],watchdog:w,reserve:()=>({choice:alt,changed:true}),deadlineMs:3000,budget:480});
  assert.equal(z.choice,cmd);assert.equal(z.record.generic_fallback,false);assert.equal(z.record.fallback_kind,null);assert.equal(z.record.native_calls,0);
  w.decide=async()=>({timed_out:true,nodes_observed_at_cutoff:0});
  const t=await decide({b:f.b,i:f.seat,revision,ownTeam:f.ownTeam,legal:[cmd,alt],watchdog:w,reserve:()=>({choice:alt,changed:true}),deadlineMs:3000,budget:480});
  assert.equal(t.choice,alt);assert.equal(t.record.generic_fallback,true);assert.equal(t.record.fallback_kind,'public-spread-reserve');assert.equal(t.record.native_calls,0);
 }finally{f.b.destroy();}
});

test('changing only the hidden Regidrago build cannot change the public reserve',()=>{
 const a=position(),b=position({altHidden:true});try{
  assert.deepEqual(a.lines,b.lines);
  const rows=['move 1 1, switch 3','switch 4, move 2 2'];
  assert.deepEqual(pick(a,rows),pick(b,rows));
 }finally{a.b.destroy();b.b.destroy();}
});

test('repair: an exposed normal attack cannot be swapped for another exposed attack to chase a one-reply score',()=>{
 const f=position();try{
  const a='move 2, move 3 1',b='move 1 1, move 2 2';
  assert.equal(pick(f,[a,b],a).choice,a);
  assert.equal(pick(f,[b,a],b).choice,b);
 }finally{f.b.destroy();}
});
test('a low-HP Fairy pivot immune to Dragon Energy is unsafe into the other foe’s Fairy/Grass pressure',()=>{
 const f=position();try{
  f.side.pokemon[3].hp=1;const bad='move 1 1, switch 3',unsafe='switch 4, move 2 2',guard='move 4, move 2 2';
  const r=pick(f,[bad,unsafe]);assert.equal(r.choice,bad);
  assert.equal(pick(f,[bad,guard,unsafe]).choice,guard);
 }finally{f.b.destroy();}
});
test('full submitted menu: after the actor is unavailable, a precommitted slow Draco plus switch is not the final anchor',()=>{
 const f=position();try{
  const bad='move 1 1, switch 3';
  const z=selectReserve({...f,baseline:bad,until:performance.now()+200});
  assert.equal(z.changed,true);assert.ok(f.legal.includes(z.choice));assert.ok(z.choice!==bad);
  assert.equal(z.rows,f.legal.length);
  const first=z.choice.split(', ')[0];assert.ok(first.startsWith('switch ')||first==='move 4');
  f.take(z.choice,'move 1, move 1 2');
  assert.equal(f.side.pokemon.find(m=>m.species.id==='salamencemega').fainted,false);
 }finally{f.b.destroy();}
});

test('do not override a sacrifice when the partner has an achievable productive attack',()=>{
 const f=position();try{
  const sacrifice='move 1 1, move 2 2',preserve='switch 4, move 2 2';
  const r=pick(f,[sacrifice,preserve]);assert.equal(r.choice,sacrifice);assert.equal(r.changed,false);
 }finally{f.b.destroy();}
});
test('full native menu with stock public-rule anchor saves a piece when both attackers are exposed',()=>{
 const f=position();try{
  // Synthetic controlled HP scenario, not a claim about the uploaded game's
  // exact partner HP: both stock attackers face a pre-action KO.
  const side=f.side;side.active[1].hp=Math.max(1,Math.floor(side.active[1].maxhp*.12));
  f.b.add('-damage',side.active[1],side.active[1].getHealth);
  f.lines=publicLines(f.b);f.pub=board(f.lines);
  const baseline=ruleCmd(f.b,f.seat,f.legal,f.pub);
  const result=selectReserve({...f,baseline,until:performance.now()+500});
  assert.ok(result.changed,JSON.stringify({baseline,result}));assert.ok(f.legal.includes(result.choice));
  f.take(result.choice,'move 1, move 1 2');
  assert.equal(side.pokemon.find(x=>x.species.id==='salamencemega').fainted,false);
 }finally{f.b.destroy();}
});
