'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runtime,publicLines}=require('../../tools/offline_arena.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {extract,options,points}=require('./order.cjs');
const owner=runtime(),sim=owner.sim,dex=sim.Dex.mod('champions'),ours=sim.Teams.import(require('../../src/python/kirlia/resources/md-practice.json').paste);
const set=(species,item,ability,nature,moves,evs)=>({species,item,ability,nature,moves,evs});
const ids=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const gZ=set('Garchomp','Garchompite Z','Rough Skin','Modest',['Earth Power','Protect','Power Gem','Dragon Pulse'],{spa:32,spe:32,hp:2});
const gSc=set('Garchomp','Choice Scarf','Rough Skin','Jolly',['Dragon Claw','Rock Slide','Earthquake','Stomping Tantrum'],{atk:32,spe:32,hp:2});
const zed=set('Regieleki','Magnet','Transistor','Timid',['Electroweb','Thunderbolt','Protect','Volt Switch'],{spa:32,spe:32,hp:2});
const dz=set('Dondozo','Leftovers','Unaware','Adamant',['Wave Crash','Order Up','Protect','Earthquake'],{atk:32,spe:32,hp:2});
const ta=set('Tatsugiri','Tatsugirinite','Commander','Timid',['Draco Meteor','Icy Wind','Muddy Water','Protect'],{spa:32,spe:32,hp:2});
const far=set('Farigiraf','Mental Herb','Armor Tail','Quiet',['Trick Room','Hyper Voice','Protect','Psychic'],{hp:32,spa:32,spd:2});
const tail=set('Whimsicott','Focus Sash','Prankster','Timid',['Tailwind','Moonblast','Protect','Encore'],{hp:2,spa:32,spe:32});
function team(a,b){return [structuredClone(a),structuredClone(b),...ours.filter(s=>![ids(a.species),ids(b.species)].includes(ids(s.species))).slice(0,4)];}
function battle(a,b,commands,extraAssert){
 for(const t of [a,b])assert.ok(owner.team(t).valid,JSON.stringify(owner.team(t).problems));
 const battle=new sim.Battle({formatid:owner.format().id,seed:[111,222,333,444],p1:{name:'A',team:structuredClone(a)},p2:{name:'B',team:structuredClone(b)},send(){}});
 const slot=x=>x.pokemon.side.id+'ab'[x.pokemon.position];
 const truth=[],run=battle.runAction;
 battle.runAction=function(action){
  if(action.choice==='move'){
   const json=x=>({slot:slot(x),move:x.move.id,speed:x.pokemon.getStat('spe'),priority:x.priority,form:x.pokemon.species.id,boost:x.pokemon.boosts.spe});
   truth.push({turn:this.turn,first:json(action),pending:this.queue.list.filter(x=>x.choice==='move').map(json)});
  }
  return run.call(this,action);
 };
 try{
  for(let n=0;n<commands.length;n++){
   const pair=commands[n];for(let i=0;i<2;i++)if(battle.sides[i].requestState){
    const c=pair[i];assert.equal(typeof c,'string');
    assert.ok(battle.choose(battle.sides[i].id,c),JSON.stringify({c,error:battle.sides[i].choice.error}));
   }
  }
  const pub=publicLines(battle),result=extract({dex,publicLines:pub,seat:0,ownRegistration:a});
  let proven=0;const samples=[];
  for(const o of result.orders){
   const t=truth.find(t=>t.turn===o.turn&&t.first.slot===o.slots[0]&&t.pending.some(p=>p.slot===o.slots[1]));
   if(!t)continue;
   const other=t.pending.find(p=>p.slot===o.slots[1]),f=t.first.slot.startsWith('p2')?t.first:other,op=f===other?t.first:other;
   const s=b.find(s=>ids(dex.species.get(s.species).baseSpecies)===o.family);
   if(!s)continue;
   const q=options(dex,o.context,s,s.evs.spe??0);
   if(!q)continue;
   assert.ok(q.some(x=>x.speed===f.speed&&x.priority===f.priority),JSON.stringify({q,f,o}));
   assert.ok(o.ownOptions.some(x=>x.speed===op.speed&&x.priority===op.priority),JSON.stringify({o,op}));
   const r=points(dex,{...s,family:o.family},[o],Array.from({length:33},(_,i)=>i));
   assert.ok(r.points.includes(s.evs.spe??0),JSON.stringify({r,o,s}));
   proven+=r.certified;
   samples.push({o,f,op,r});
  }
  assert.ok(samples.length,JSON.stringify({pub,result,truth}));
  if(extraAssert)extraAssert(samples,result,pub);
  return {proven,samples,result,pub};
 }finally{battle.destroy();}
}
test('actual native Mega-Z and Scarf order, ties preserved',()=>{
 const a=team(ours[0],ours[3]);
 for(const [s,cmd] of [[gZ,'move 1 1 mega'],[gSc,'move 1 2']]){
  const b=team(s,ours[3]);
  const r=battle(a,b,[['team 1234','team 1234'],['move 2 mega, move 2 2',cmd+', move 2 2']]);
  assert.ok(r.proven);
 }
});
test('actual Grassy Glide priority +1 on both grounded Rillaboom, ordinary attacks still compared in terrain',()=>{
 const a=team(ours[2],ours[3]),b=team({...ours[2],evs:{hp:2,atk:32,spe:32}},ours[3]);
 const r=battle(a,b,[['team 1234','team 1234'],['move 2 2, move 2 2','move 2 2, move 2 2']],(samples)=>{
  assert.ok(samples.some(s=>s.f.priority===1&&s.op.priority===1&&s.o.context.terrain==='grassyterrain'));
 });
 assert.ok(r.proven);
});
test('native Electroweb changes next actor speed: compare pending Speed before first action and updated next snapshot',()=>{
 const a=team(ours[0],ours[3]),b=team(zed,ours[3]);
 const r=battle(a,b,[['team 1234','team 1234'],['move 2 mega, move 2 2','move 1, move 2 2']],(samples,result,pub)=>{
  assert.ok(pub.some(l=>l.includes('|spe|1')));
  assert.ok(samples.some(s=>s.f.move==='electroweb'&&s.op.boost===0));
 });
 assert.ok(r.proven);
});
test('native Tailwind and Trick Room public turn transitions, ordinary pending comparisons in changed field',()=>{
 const a=team(tail,ours[3]),b=team(far,ours[4]);
 const r=battle(a,b,[['team 1234','team 1234'],['move 1, move 4','move 1, move 4'],['move 2 1, move 2 1','move 4 2, move 2 2']],(samples,result,pub)=>{
  assert.ok(pub.some(l=>l.includes('Trick Room'))&&pub.some(l=>l.includes('Tailwind')));
  assert.ok(samples.some(s=>s.o.trickRoom&&s.o.turn===2),JSON.stringify({samples,result,pub}));
 });
 assert.ok(r.proven);
});
test('native Commander: host boost contributes, swallowed actor never compared',()=>{
 const a=team(ours[0],ours[3]),b=team(dz,ta);
 const r=battle(a,b,[['team 1234','team 1234'],['move 2 mega, move 2 1','move 1 2, pass']],(samples)=>{
  assert.ok(samples.some(s=>s.o.family==='dondozo'&&s.f.boost===2&&s.o.context.boost===2));
  assert.ok(samples.every(s=>s.o.family!=='tatsugiri'));
 });
 assert.ok(r.proven);
});
test('fractional priority hidden uncertainty, ambiguous Gale Wings full HP, and ties do not discard',()=>{
 const c={form:'sableye',move:'willowisp',ability:null,item:null,boost:0,status:'',hp:1,weather:'',terrain:'',volatiles:[]};
 const base={species:'Sableye',nature:'Careful',item:'Sitrus Berry',moves:['Will-O-Wisp'],family:'sableye'};
 assert.equal(options(dex,c,{...base,ability:'Stall'},32),null);
 assert.equal(options(dex,c,{...base,ability:'Prankster',item:'Quick Claw'},32),null);
 const q=options(dex,c,{...base,ability:'Prankster'},32);assert.equal(q[0].priority,1);
 const tie={family:'sableye',move:'willowisp',context:c,ownOptions:q,foeFirst:true,trickRoom:false};
 assert.deepEqual(points(dex,{...base,ability:'Prankster'},[tie],[32]).points,[32]);
 const invalid={...tie,ownOptions:[{priority:1,speed:q[0].speed+1}]};
 assert.deepEqual(points(dex,{...base,ability:'Prankster'},[invalid],[32]).points,[]);
 const otherBracket={...invalid,ownOptions:[{priority:0,speed:1000}]};
 assert.deepEqual(points(dex,{...base,ability:'Prankster'},[otherBracket],[32]).points,[32]);
});
test('Gale Wings rounded HP cannot certify bracket and opposing Levitate keeps Grassy Glide ordinary',()=>{
 const talon={species:'Talonflame',item:'Sharp Beak',ability:'Gale Wings',nature:'Jolly',moves:['Brave Bird'],family:'talonflame'};
 const c={form:'talonflame',move:'bravebird',ability:null,item:null,boost:0,status:'',hp:1,weather:'',terrain:'grassyterrain',volatiles:[]};
 const q=options(dex,c,talon,32);
 assert.deepEqual([...new Set(q.map(x=>x.priority))].sort(),[0,1]);
 const o={family:'talonflame',move:'bravebird',context:c,ownOptions:[{priority:0,speed:1000}],foeFirst:true,trickRoom:false};
 assert.deepEqual(points(dex,talon,[o],[32]).points,[32]);
 const rill={species:'Rillaboom',item:'Assault Vest',ability:'Grassy Surge',nature:'Adamant',moves:['Grassy Glide']};
 const gc={...c,form:'rillaboom',move:'grassyglide'};
 assert.equal(options(dex,gc,rill,32)[0].priority,1);
 // Levitate here tests native priority applicability, not asserting a legal
 // Rillaboom registration. It models a publicly possible replaced ability
 // only in the isolated priority hook test.
 assert.equal(options(dex,{...gc,ability:'levitate'},rill,32)[0].priority,0);
});
test('contradictory publicly revealed move does not manufacture a joint registration',()=>{
 const base=require('../meta_belief/belief.cjs'),model2=require('./model.cjs');
 const a=team(ours[0],ours[3]),b=team(gZ,ours[3]),family=id=>ids(dex.species.get(id).baseSpecies);
 const source={species:Object.fromEntries(b.map(s=>[family(s.species),{sets:[{...s,formOnMega:s===b[0]?'Garchomp-Mega-Z':null,sp:null}]}]))};
 const registration={event:'x',sets:b.map(s=>({family:family(s.species),index:0}))};
 const model=base.compile(dex,source,[registration]),calibration={wholeUnknown:.4,memberUnknown:.4};
 const publicLines=['|clearpoke',...a.map(s=>'|poke|p1|'+s.species+', L50|'),...b.map(s=>'|poke|p2|'+s.species+', L50|'),'|start','|switch|p1a: Salamence|Salamence, L50|100/100','|switch|p2a: Garchomp|Garchomp, L50|100/100','|turn|1','|move|p2a: Garchomp|Flamethrower|p1a: Salamence'];
 const f=model2.forecast({dex,model,calibration,publicLines,seat:0,ownRegistration:a});
 assert.equal(f.member.garchomp.unknown,1);assert.deepEqual(f.member.garchomp.entries,[]);assert.equal(f.whole.unknown,1);
});
