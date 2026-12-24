'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {owner,sim,ours,step}=require('../../tools/strategy_eval.cjs'),{publicLines}=require('../../tools/offline_arena.cjs');
const {analyze}=require(process.env.KIRLIA_META_ENGINE?path.resolve(process.env.KIRLIA_META_ENGINE):'../meta_engine/engine.cjs');
const calc=require('@smogon/calc'),dex=sim.Dex.mod('champions'),id=sim.toID;
const M=(species,ability,item,moves,nature='Modest',evs={spe:32,spa:32,hp:2})=>({species,ability,item,moves,nature,evs,level:50});
const ch=M('Garchomp','Rough Skin','Garchompite Z',['Draco Meteor','Earth Power','Protect','Power Gem'],'Timid');
const buddy=ours[1];
function pri(sets){
 const species={};for(const m of sets){
  const name=dex.species.get(m.species);const s=species[id(name.baseSpecies)]??={total:0,sets:[]};
  s.total++;s.sets.push({species:m.species,formOnMega:dex.items.get(m.item).megaStone?.[name.name]||null,item:m.item,ability:m.ability,moves:m.moves,nature:m.nature,sp:m.evs,count:1,events:{synthetic:1}});
 }return {species};
}
function battle(own,foes){
 const b=new sim.Battle({formatid:owner.format().id,seed:[211,321,33,17],send(){},p1:{name:'Student',team:structuredClone([...own,...ours.slice(3,5)])},p2:{name:'Practice',team:structuredClone([...foes,...ours.slice(3,5)])}});
 step(b,['team 1234','team 1234']);return b;
}
function forecast(b,own,sets){return analyze({publicLines:publicLines(b),ownRegistration:own,ownRequest:structuredClone(b.p1.activeRequest),seat:0,prior:pri(sets)});}
function ranges(o,h){const row=o.hypotheses.find(h);assert.ok(row&&row.speed,'missing speed hypothesis '+JSON.stringify([o.unknown,o.hypotheses.map(q=>[q.form,q.slot,q.speed])]));return [row.speed.min,row.speed.max];}
function expectRow(o,a,m,t){const r=o.damage.find(x=>x.actor===a&&x.move===m&&x.target===t&&!x.helpingHand);assert.ok(r,'missing damage '+[a,m,t].join('>')+' '+JSON.stringify(o.unknown));return r;}
test('distinct pre-reveal Garchomp stone branches use their native post-transformation action speeds; no prior access to actual item',()=>{
 const own=[ours[0],ours[2]],gNormal={...ch,item:'Garchompite'},sets=[ch,gNormal,buddy],b=battle(own,[ch,buddy]),alt=battle(own,[gNormal,buddy]);
 try{const o=forecast(b,own,sets),q=forecast(alt,own,sets),noTime=({elapsedMs,...rest})=>rest;
  assert.deepEqual(noTime(o),noTime(q));assert.deepEqual(publicLines(b),publicLines(alt));
  for(const [board,testForm] of [[b,'garchompmegaz'],[alt,'garchompmega']]){
   const native=board.p2.active[0],pre=native.getStat('spe');assert.deepEqual(ranges(o,h=>h.form==='garchomp'),[pre,pre]);
   assert.ok(board.actions.runMegaEvo(native));const actual=native.getStat('spe');assert.equal(native.species.id,testForm);assert.deepEqual(ranges(o,h=>h.form===testForm),[actual,actual]);
  }assert.equal(b.p2.active[0].getStat('spe')>b.p1.active[0].getStat('spe'),true);
 }finally{b.destroy();alt.destroy();}
});
test('Scarf does not imply priority; priority and room compared with independent actual native field',()=>{
 const own=[ours[0],ours[2]],r=M('Regidrago','Dragon’s Maw','Choice Scarf',['Dragon Energy','Draco Meteor','Dragon Pulse','Earth Power'],'Timid'),foes=[r,buddy],b=battle(own,foes);
 try{const check=()=>{const o=forecast(b,own,foes),sp=b.p2.active[0].getStat('spe');assert.deepEqual(ranges(o,h=>h.species==='regidrago'),[sp,sp]);assert.equal(expectRow(o,'regidrago','dragonenergy','salamence').priority,0);assert.equal(expectRow(o,'rillaboom','grassyglide','regidrago').priority,1);return o;};
  check();b.field.addPseudoWeather('trickroom',b.p2.active[0]);const o=check();assert.ok(o.confirmed.some(s=>/Trick Room/.test(s)));assert.ok(o.speed.find(x=>x.label.includes('Regidrago')).note.includes('after Salamence'));
 }finally{b.destroy();}
});
test('weather boost and a public Speed stage use native effective Speed before attack; Drizzle alone is not the ability',()=>{
 const own=[ours[0],ours[2]],king=M('Basculegion','Swift Swim','Life Orb',['Aqua Jet','Wave Crash','Protect','Last Respects'],'Jolly',{atk:32,spe:32,hp:2}),pel=M('Pelipper','Drizzle','Focus Sash',['Weather Ball','Tailwind','Protect','Hurricane']),b=battle(own,[king,pel]);
 try{assert.equal(b.field.weather,'raindance');b.boost({spe:1},b.p2.active[0]);const o=forecast(b,own,[king,pel]);const sp=b.p2.active[0].getStat('spe');assert.deepEqual(ranges(o,h=>h.species==='basculegion'),[sp,sp]);assert.ok(sp>300);}
 finally{b.destroy();}
});
test('Commander: no swallowed partner is recommended as a damage target even when spread move is registered',()=>{
 const own=[ours[0],ours[4]],t=M('Tatsugiri','Commander','Focus Sash',['Draco Meteor','Icy Wind','Protect','Muddy Water']),d=M('Dondozo','Unaware','Leftovers',['Order Up','Protect','Wave Crash','Earthquake'],'Adamant',{hp:32,atk:32,spe:2}),b=battle(own,[d,t]);
 try{const o=forecast(b,own,[d,t]);assert.ok(b.p2.active[1].volatiles.commanding);assert.ok(o.ruledOut.some(s=>/Tatsugiri cannot act or be hit/.test(s)));assert.ok(!o.damage.some(r=>r.target==='tatsugiri'||r.actor==='tatsugiri'));assert.ok(expectRow(o,'primarina','hypervoice','dondozo').max>0);}
 finally{b.destroy();}
});
test('independent damage calculator (Champions gen 0), multi-target, STAB, spread and immunity in clear weather',()=>{
 const own=[M('Charizard','Blaze','Sitrus Berry',['Heat Wave','Dragon Pulse','Protect','Flamethrower']),M('Garchomp','Rough Skin','Focus Sash',['Dragon Claw','Earthquake','Protect','Rock Slide'],'Jolly',{atk:32,spe:32,hp:2})];
 const foes=[M('Rillaboom','Grassy Surge','Assault Vest',['Wood Hammer','Grassy Glide','High Horsepower','Fake Out'],'Adamant',{hp:32,atk:32,spd:2}),M('Arcanine','Flash Fire','Leftovers',['Heat Wave','Extreme Speed','Protect','Flare Blitz'],'Calm',{spd:30,hp:30,def:6})],b=battle(own,foes);
 try{const o=forecast(b,own,foes),gen=calc.Generations.get(0),f=new calc.Field({gameType:'Doubles',terrain:'Grassy'});let n=0;
  for(const side of [0,1]){const us=side?foes:own,them=side?own:foes;
   for(const a of us)for(const mid of a.moves)for(const t of them){
    const mv=dex.moves.get(mid);if(mv.category==='Status')continue;
    // Published 0.12.0 reference has known item discrepancies; this independent scalar panel excludes those contexts.
    if((a.item==='Choice Specs'||t.item==='Assault Vest')&&mv.category==='Special')continue;
    const r=expectRow(o,id(a.species),id(mid),id(t.species)),pa=new calc.Pokemon(gen,a.species,{...a,level:50}),pt=new calc.Pokemon(gen,t.species,{...t,level:50}),roll=calc.calculate(gen,pa,pt,new calc.Move(gen,mv.name),f).range(),v=roll.map(x=>100*x/pt.maxHP());
    assert.deepEqual([r.min,r.max],[Math.floor(v[0]*10)/10,Math.ceil(v[1]*10)/10],r.label);n++;
    }
  }assert.ok(n>=20);assert.equal(expectRow(o,'charizard','heatwave','arcanine').max,0);assert.equal(expectRow(o,'garchomp','earthquake','arcanine').min>0,true);
 }finally{b.destroy();}
});
test('when a real public execution contradicts every registered build it is unknown, not impossible',()=>{
 const own=[ours[0],ours[2]],physical={...ch,item:'Garchompite',moves:['Dragon Claw','Rock Slide','Protect','Stomping Tantrum']},b=battle(own,[ch,buddy]);
 try{
  const lines=[...publicLines(b),'|move|p2a: Garchomp|Draco Meteor|p1a: Salamence'];
  const o=analyze({publicLines:lines,ownRegistration:own,ownRequest:structuredClone(b.p1.activeRequest),seat:0,prior:pri([physical,buddy])});
  assert.equal(o.hypotheses.some(h=>h.slot==='p2a'),false);
  assert.ok(o.unknown.some(x=>/Garchomp.*no source-backed set/i.test(x)));
  assert.ok(!o.ruledOut.some(x=>/draco meteor/i.test(x)));
  assert.throws(()=>analyze({publicLines:[...lines,'|request|{}'],ownRegistration:own,ownRequest:b.p1.activeRequest,seat:0,prior:pri([physical,buddy])}),/Private channel/);
 }finally{b.destroy();}
});
