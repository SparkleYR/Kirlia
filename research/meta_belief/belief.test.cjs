'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runtime}=require('../../tools/offline_arena.cjs');
const {compile,calibrate,forecast,effectiveSpeed,allowedPoints,refKey,observations}=require('./belief.cjs');
const owner=runtime(),dex=owner.sim.Dex.mod('champions');
const ours=owner.sim.Teams.import(require('../../src/python/kirlia/resources/md-practice.json').paste);
const row=(species,item,nature,ability,moves,formOnMega=null)=>({species,item,nature,ability,moves,formOnMega,sp:null});
const gZ=row('Garchomp','Garchompite Z','Modest','Rough Skin',['Earth Power','Dragon Pulse','Protect','Power Gem'],'Garchomp-Mega-Z');
const g0=row('Garchomp','Life Orb','Jolly','Rough Skin',['Rock Slide','Stomping Tantrum','Dragon Claw','Protect']);
const gS=row('Garchomp','Choice Scarf','Jolly','Rough Skin',['Rock Slide','Earthquake','Dragon Claw','Protect']);
const other=[row('Floette-Eternal','Floettite','Modest','Flower Veil',['Protect','Moonblast','Calm Mind','Dazzling Gleam'],'Floette-Mega'),row('Rillaboom','Assault Vest','Adamant','Grassy Surge',['Fake Out','Grassy Glide','Wood Hammer','High Horsepower']),row('Sneasler','White Herb','Jolly','Unburden',['Fake Out','Dire Claw','Close Combat','Protect']),row('Incineroar','Sitrus Berry','Careful','Intimidate',['Fake Out','Parting Shot','Flare Blitz','Darkest Lariat']),row('Basculegion','Focus Sash','Jolly','Adaptability',['Protect','Last Respects','Wave Crash','Aqua Jet'])];
const id=x=>dex.toID(dex.species.get(x).baseSpecies);
const prior={species:{garchomp:{sets:[g0,gZ,gS]},...Object.fromEntries(other.map(s=>[id(s.species),{sets:[s]}]))}};
const mk=(event,index)=>({event,sets:[{family:'garchomp',index},...other.map(s=>({family:id(s.species),index:0}))]});
const train=[mk('E1',0),mk('E2',1),mk('E2',2)],model=compile(dex,prior,train),calibration=calibrate(model,[mk('E3',2)],dex,prior);
const prefix=['|clearpoke',...['Garchomp',...other.map(s=>s.species)].map(s=>'|poke|p2|'+s+', L50|'),...ours.map(s=>'|poke|p1|'+s.species+', L50|'),'|start','|switch|p1a: Salamence|Salamence, L50|100/100','|switch|p2a: Garchomp|Garchomp, L50|100/100','|turn|1'];
function f(extra,mode='order'){return forecast({dex,model,calibration,publicLines:[...prefix,...extra],seat:0,ownRegistration:ours,mode});}
test('no stone/ability/sp product; whole roster branches keep separate registrations and mass',()=>{
 const x=f([]);assert.equal(x.whole.entries.length,3);assert.equal(x.member.garchomp.entries.length,3);
 assert.ok(Math.abs(x.member.garchomp.entries.reduce((s,r)=>s+r.p,0)+x.member.garchomp.unknown-1)<1e-10);
 assert.ok(x.member.garchomp.unknown>=0.1);
 assert.equal(x.wholeRegistrations.before,3);
});
test('revealed Mega-Z constrains actual stone, and moves may not create fictitious joint sets',()=>{
 const x=f(['|-mega|p2a: Garchomp|Garchomp|Garchompite Z','|detailschange|p2a: Garchomp|Garchomp-Mega-Z, L50','|move|p2a: Garchomp|Earth Power|p1a: Salamence']);
 assert.deepEqual(x.member.garchomp.entries.map(s=>s.key),['garchomp/1']);
 assert.ok(x.member.garchomp.unknown>calibration.memberUnknown);
 assert.equal(x.wholeRegistrations.after,1);
 const impossible=f(['|move|p2a: Garchomp|Flamethrower|p1a: Salamence']);
 assert.equal(impossible.member.garchomp.unknown,1);
});
test('historical item loss not conflated with prior item, transfer invalidates exclusion',()=>{
 const x=f(['|-enditem|p2a: Garchomp|Life Orb','|move|p2a: Garchomp|Dragon Claw|p1a: Salamence']);
 assert.deepEqual(x.member.garchomp.entries.map(s=>s.key),['garchomp/0']);
 const t=f(['|move|p1a: Salamence|Trick|p2a: Garchomp','|-item|p2a: Garchomp|Life Orb|[from] move: Trick']);
 assert.equal(t.member.garchomp.entries.length,3);
});
test('speed bounds equal native effective speed for plain forms and cover native Scarf TWind/par',()=>{
 const cases=[gZ,g0,gS];
 for(const r of cases){
  const b=new owner.sim.Battle({formatid:owner.format().id,p1:{name:'x',team:ours},p2:{name:'y',team:[{species:r.species,item:r.item,ability:r.ability,nature:r.nature,moves:r.moves,evs:{spe:32,atk:32,hp:2}},...ours.slice(1)]},seed:[12,22,33,44],send(){}});
  try{
   b.choose('p1','team 1234');b.choose('p2','team 1234');
   const m=b.sides[1].active[0];if(r.formOnMega)b.actions.runMegaEvo(m);
   const ctx={form:m.species.id,boost:0,item:m.item,ability:m.ability,tailwind:false,status:''};
   for(const tw of [false,true]){
    if(tw){m.side.addSideCondition('tailwind',m);ctx.tailwind=true;}
    for(const par of [false,true]){
     if(par){m.status='par';ctx.status='par';}else{m.status='';ctx.status='';}
     const arr=effectiveSpeed(dex,ctx,r,32);assert.ok(arr&&arr[0]<=m.getStat('spe')&&arr[1]>=m.getStat('spe'),JSON.stringify({ctx,arr,s:m.getStat('spe')}));
    }
   }
  }finally{b.destroy();}
 }
});
test('two historical inequalities retain a COMMON point and ties remain admissible; priority order not used',()=>{
 const s={...gZ,family:'garchomp'},context={form:'garchompmegaz',item:'garchompitez',ability:'levitate',boost:0,status:null,tailwind:false};
 const o={family:'garchomp',move:'earthpower',ownRange:[190,190],foeFirst:true,trickRoom:false,context};
 const pts=allowedPoints(dex,s,[o]);assert.ok(pts.length&&pts.length<33);assert.ok(pts.includes(19));
 assert.deepEqual(allowedPoints(dex,s,[o,{...o,ownRange:[185,185],foeFirst:false}]),[]);
 const pri=f(['|move|p2a: Garchomp|Protect|p2a: Garchomp','|move|p1a: Salamence|Draco Meteor|p2a: Garchomp']);
 assert.equal(pri.observed.orders.length,0);
});
test('same-priority first pair only, ignore private channels and Illusion',()=>{
 assert.throws(()=>observations({dex,publicLines:[...prefix,'|request|{"secret":true}'],seat:0,ownRegistration:ours}),/Spectator/);
 const x=f(['|move|p2a: Garchomp|Rock Slide|p1a: Salamence','|-damage|p1a: Salamence|90/100','|move|p1a: Salamence|Draco Meteor|p2a: Garchomp']);
 assert.equal(x.observed.orders.length,1);assert.ok(x.member.garchomp.entries.some(x=>x.key==='garchomp/2'));
 const ambiguous=f(['|replace|p2a: Garchomp|Garchomp, L50|100/100','|move|p2a: Garchomp|Rock Slide|p1a: Salamence']);
 assert.ok(ambiguous.observed.bad);assert.equal(ambiguous.member.garchomp.entries.length,3);
});
test('native complete turn: Mega-Z and Scarf/base historical ordering constrains SP without true opponent data',()=>{
 for(const [r,key,cmd] of [[gZ,'garchomp/1','move 1 1 mega'],[gS,'garchomp/2','move 3 2'],[g0,'garchomp/0','move 3 2']]){
  const foe=[{species:r.species,item:r.item,ability:r.ability,nature:r.nature,moves:r.moves,evs:{hp:2,[r===gZ?'spa':'atk']:32,spe:32}},...ours.slice(1)];
  const b=new owner.sim.Battle({formatid:owner.format().id,p1:{name:'A',team:structuredClone(ours)},p2:{name:'B',team:foe},seed:[9,11,22,33],send(){}});
  try{
   b.choose('p1','team 1456');b.choose('p2','team 1456');
   assert.ok(b.choose('p1','move 2 mega, move 2 2'));
   assert.ok(b.choose('p2',cmd+', move 2 2'));
   const pub=require('../../tools/offline_arena.cjs').publicLines(b);
   const res=forecast({dex,model,calibration,publicLines:pub,seat:0,ownRegistration:ours,mode:'order'});
   assert.ok(res.observed.orders.length,JSON.stringify(pub));
   assert.ok(res.member.garchomp.entries.some(s=>s.key===key));
   assert.ok(res.member.garchomp.points[key].includes(32));
   assert.ok(Object.values(res.member.garchomp.points).some(a=>a.length<33)||res.member.garchomp.entries.length<3);
  }finally{b.destroy();}
 }
});
