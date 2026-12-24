'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),U=require('./runtime.cjs'),{analyze}=require('./engine-next.cjs'),{render}=require('./page.cjs'),A=require('../../tools/offline_arena.cjs');
const o=U.runtime(),d=o.sim.Dex.mod('champions'),id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const set=(species,ability,item,moves)=>({species,ability,item,moves,nature:'Modest',level:50,evs:{hp:32,spa:32,spe:2},gender:d.species.get(species).gender||'M'});
const left=[set('Incineroar','Blaze','Sitrus Berry',['Flare Blitz','Protect']),set('Sylveon','Pixilate','Leftovers',['Protect','Hyper Voice']),set('Sneasler','Unburden','White Herb',['Protect','Close Combat']),set('Kingambit','Defiant','Black Glasses',['Protect','Kowtow Cleave']),set('Garchomp','Rough Skin','Life Orb',['Dragon Claw','Protect']),set('Milotic','Competitive','Mystic Water',['Protect','Muddy Water'])];
const right=[set('Heatran','Flash Fire','Heatranite',['Flamethrower','Protect']),set('Primarina','Liquid Voice','Mystic Water',['Hyper Voice','Protect']),set('Whimsicott','Prankster','Focus Sash',['Protect','Moonblast']),set('Rillaboom','Grassy Surge','Assault Vest',['Fake Out','Wood Hammer']),set('Baxcalibur','Thermal Exchange','Life Orb',['Protect','Glacial Lance']),set('Incineroar','Intimidate','Sitrus Berry',['Fake Out','Flare Blitz'])];
// These are explicit native laboratory fixtures with known points, not a
// claim of tournament registration prevalence. No product prior is modified.
right[4].moves=['Protect','Glaive Rush'];
function witnessPrior(sets){const p={species:{}};for(const m of sets){const sp=d.species.get(m.species),entry={species:m.species,formOnMega:d.items.get(m.item).megaStone?.[sp.name]||null,item:m.item,ability:m.ability,moves:m.moves,nature:m.nature,sp:m.evs,count:1,topEight:0,events:{}};p.species[id(sp.baseSpecies)]={total:1,topEight:0,sets:[entry]};}return p;}
function make(heatSeat,activate){
 const teams=heatSeat?[left,right]:[right,left];
 for(const t of teams)assert.ok(o.team(t).valid,o.team(t).problems?.join('; '));
 const b=new o.sim.Battle({formatid:U.FORMAT,p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])},seed:[1,2,3,4],send(){}});
 assert.ok(b.choose('p1','team 1234'));assert.ok(b.choose('p2','team 1234'));
 const h=b.sides[heatSeat].active[0],a=b.sides[1-heatSeat].active[0];
 function advance(heat,foe){const rows=[];rows[heatSeat]=heat;rows[1-heatSeat]=foe;for(let i=0;i<2;i++)assert.ok(b.choose('p'+(i+1),rows[i]),b.sides[i].choice.error);}
 // Genuine ordinary native turn boundaries, not artificial mid-turn
 // mutation: Fire Boost activates on base Heatran, then it Mega Evolves
 // through its actual offered command, so the newer public evidence gate
 // can verify complete chronology while preserving the exact damage check.
 advance('move 1 2, move 2',activate?'move 1 1, move 1':'move 2, move 1');
 if(activate)assert.ok(h.volatiles.flashfire);
 advance('move 2 mega, move 2','move 2, move 1');
 assert.equal(h.species.id,'heatranmega');
 return {b,h,teams,heatSeat,advance};
}
function exactRange(f){
 const b=f.b,m=f.h,t=b.sides[1-f.heatSeat].active[1],mx=t.maxhp;
 const vals=[15,0].map(roll=>{const w=o.clone(b);try{const a=w.sides[f.heatSeat].active[0],z=w.sides[1-f.heatSeat].active[1],v=w.dex.getActiveMove('flamethrower');w.setActiveMove(v,a,z);v.willCrit=false;w.randomizer=n=>Math.floor(n*(100-roll)/100);return w.actions.getDamage(a,z,v,true);}finally{w.destroy();}});
 return [Math.floor(vals[0]/mx*1000)/10,Math.ceil(vals[1]/mx*1000)/10];
}
function read(f,seat){
 const b=f.b,out=analyze({owner:o,publicLines:U.publicLines(b),ownRegistration:f.teams[seat],ownRequest:structuredClone(b.sides[seat].activeRequest),seat,prior:witnessPrior(f.teams[1-seat])});
 const row=out.damage.find(x=>x.actor==='heatranmega'&&x.target==='sylveon'&&x.move==='flamethrower');assert.ok(row,JSON.stringify(out.unknown));return {out,row};
}
for(const heatSeat of [0,1])test('next public observer explains actual Mega Fire Boost in both relative seats, exact condition-certified damage',()=>{
 const boosted=make(heatSeat,true),plain=make(heatSeat,false);
 try{
  for(const seat of [heatSeat,1-heatSeat]){
   const a=read(boosted,seat),z=read(plain,seat);assert.deepEqual([a.row.min,a.row.max],exactRange(boosted));assert.deepEqual([z.row.min,z.row.max],exactRange(plain));assert.ok(a.row.max>z.row.max);
   assert.ok(a.out.confirmed.some(x=>x.includes('publicly witnessed Fire Boost')));assert.ok(!z.out.confirmed.some(x=>x.includes('publicly witnessed Fire Boost')));
   assert.match(render({phase:'move',analysis:a.out}),/publicly witnessed Fire Boost/);
  }
  boosted.advance('switch 3, move 2','move 2, move 1');
  boosted.advance('switch 3, move 2','move 2, move 1');
  assert.equal(boosted.b.sides[heatSeat].active[0],boosted.h);
  const after=read(boosted,1-heatSeat);assert.ok(!after.out.confirmed.some(x=>x.includes('publicly witnessed Fire Boost')));assert.deepEqual([after.row.min,after.row.max],exactRange(boosted));assert.ok(!boosted.h.volatiles.flashfire);
 }finally{boosted.b.destroy();plain.b.destroy();}
});
test('next analyzer refuses historical native owner even though format name matches',()=>{
 assert.throws(()=>analyze({owner:A.runtime(),publicLines:[],ownRegistration:left,ownRequest:{},seat:0}),/Exact corrected 7aa/);
});
