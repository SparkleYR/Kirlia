'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),G=require('./game.cjs'),H=require('./hypotheses.cjs'),R=require('./race.cjs'),{six,sha}=require('./common.cjs'),{stream}=require('../../src/python/kirlia/simulator/md_actions.cjs'),fs=require('node:fs'),path=require('node:path');
const tr=require('./out/training.json'),panel=require('./out/panel.json'),prior=require('../meta_only/observed-sets.json'),orig=require('../meta_only/registration-teams.json');
test('time-forward six/identity group disjoint prior, genuinely different rosters, legal full registrations',()=>{
 const keys=new Set(panel.selected.map(t=>six(t.species))),players=new Set(panel.selected.map(t=>t.playerKey)),early=new Set(orig.teams.filter(t=>prior.events[t.event].date<tr.cutoff&&!players.has(t.playerKey)&&!keys.has(six(t.sets.map(x=>prior.species[x.family].sets[x.index])))).map(t=>JSON.stringify(t.sets.map(x=>{
 const m=prior.species[x.family].sets[x.index];return {species:m.species,item:m.item,ability:m.ability,moves:m.moves,nature:m.nature,sp:m.sp,formOnMega:m.formOnMega};
 }))));
 assert.equal(keys.size,panel.selected.length);assert.equal(players.size,panel.selected.length);assert.equal(tr.teams.length,panel.trainRows);
 assert.ok(tr.teams.every(t=>!keys.has(six(t.sets))&&early.has(JSON.stringify(t.sets))&&prior.events[t.event].date<tr.cutoff));
 for(const g of panel.selected)for(const v of g.variants)assert.equal(G.owner.team(v).valid,true);
});
test('preview anchor and candidates only use own registration and public names, diverse full legal lead/backline plans',()=>{
 for(let k=0;k<panel.selected.length;k++){
  const a=panel.selected[k],b=panel.selected[(k+1)%panel.selected.length],rank=G.rankPlans(a.variants[0],b.species),p=G.candidates(rank);
  assert.equal(p[0],rank[0].order);assert.equal(p.length,5);assert.ok(p.every(c=>/^[1-6]{4}$/.test(c)&&new Set(c).size===4));
  assert.ok(p.some(c=>G.lead(c)!==G.lead(p[0])&&G.four(c)!==G.four(p[0])));
  assert.ok(p.some(c=>G.lead(c)===G.lead(p[0])&&G.four(c)!==G.four(p[0])));
 }
});
test('world generation uses distinct complete legal hypotheses from observed coherent cores, not held-out full roster',()=>{
 const h=H.fromTraining(tr);
 for(const g of panel.selected){const w=H.generate(h,g.species,stream(71),4);assert.equal(w.length,4);assert.equal(new Set(w.map(x=>x.hash)).size,4);assert.ok(w.every(x=>x.donorOverlap>=2));
  for(const x of w){assert.equal(G.owner.team(x.team).valid,true);assert.equal(six(x.team),six(g.species));}
 }
 assert.throws(()=>H.generate(h,['Never Appeared',...panel.selected[0].species.slice(1)],stream(71),4));
});
test('race rejects partial blocks and gain confined to one hidden world/bring/policy',()=>{
 const c=[{world:0,bring:0,mode:'p'},{world:0,bring:1,mode:'p'},{world:1,bring:0,mode:'d'},{world:1,bring:1,mode:'d'}];
 const r=x=>x.map(score=>({score}));assert.equal(R.acceptable(r([1]),r([0]),c,.25),false);assert.equal(R.acceptable(r([1,1,0,0]),r([0,0,1,1]),c,.25),false);
 assert.equal(R.acceptable(r([1,1,1,0]),r([0,1,0,0]),c,.25),true);
});
test('physical seat swap real paired complete native games independently replay, and tiny clock returns stock anchor',async()=>{
 const a=panel.selected[0],b=panel.selected[1],own=a.variants[1],other=b.variants[0],orders=[G.rankPlans(own,b.species)[0].order,G.rankPlans(other,a.species)[0].order];
 for(const swap of [false,true]){const r=G.terminal([own,other],orders,['balanced','reserve'],27131,swap,{tape:true});assert.ok(r.turns>0);G.verify([own,other],27131,swap,r);}
 const h=sha(fs.readFileSync(path.join(__dirname,'out/training.json'))),r=await R.choose({ownTeam:own,foeSpecies:b.species,trainingHash:h},80);assert.equal(r.order,orders[0]);assert.ok(!r.acceptance);assert.ok(r.initialMs<r.totalMs);
});
test('sun matchup with native Blaze: no null move stat callback in either physical seat',()=>{
 const a=panel.selected.find(t=>t.tag==='Sun'),b=panel.selected.find(t=>t.tag==='Priority/terrain'),own=a.variants[0],other=b.variants[1];
 const orders=[G.rankPlans(own,b.species)[0].order,G.rankPlans(other,a.species)[0].order];
 assert.ok(own.some(m=>m.ability==='Blaze')); // a real selected registration, not a fake callback fixture
 for(const swap of [false,true]){const r=G.terminal([own,other],orders,['balanced','pressure'],44829+3*37+4*11,swap,{tape:true});G.verify([own,other],44829+3*37+4*11,swap,r);}
});
test('native move-context stat guards: Blaze, Torrent, Overgrow, Swarm; unknown ability modifiers not invented',()=>{
 const {ownAttack}=require('./policy.cjs'),{build}=require('./common.cjs');
 const abilities=['Blaze','Torrent','Overgrow','Swarm','Huge Power','Guts'],known=abilities.map(a=>tr.teams.flatMap(t=>t.sets).find(m=>m.ability===a));
 const team=G.owner.team(build(G.dex,known,0));assert.equal(team.valid,true);
 for(let i=0;i<4;i++){
  const b=G.battle([team.team,panel.selected[0].variants[0]],7881,false);
  try{
   let order=String(i+1)+[1,2,3,4,5,6].filter(n=>n!==i+1).slice(0,3).join('');
   assert.ok(b.choose('p1','team '+order));assert.ok(b.choose('p2','team 1234'));
   const m=b.p1.active[0],type=['Fire','Water','Grass','Bug'][i],stat=['spa','spa','spa','atk'][i],ab=m.ability;
   assert.equal(ab,abilities[i].toLowerCase());assert.throws(()=>m.getStat(stat),/null/);
   const raw=m.getStat(stat,false,true);m.hp=Math.floor(m.maxhp/3);
   assert.equal(ownAttack(m,m.species,stat,ab,type),raw*1.5);
   assert.equal(ownAttack(m,m.species,stat,ab,'Psychic'),raw);
  }finally{b.destroy();}
 }
});
