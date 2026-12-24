'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const prior=require('./observed-sets.json'), external=require('./victory-road-check.json');
const {readSet,native}=require('./build_prior.cjs');
test('counts represent individual coherent source sets, separating underreported hypotheses from impossible outcomes',()=>{
  const b=prior.species.garchomp, count=item=>b.sets.filter(x=>x.item===item).reduce((n,x)=>n+x.count,0);
  assert.equal(b.total,321);assert.equal(count('Garchompite Z'),118);assert.equal(count('Garchompite'),1);
  assert.equal(count('Choice Scarf'),72);assert.equal(count('Life Orb'),98);
  assert.ok(count('Garchompite Z')<b.total/2);
  assert.ok(b.sets.every(s=>s.sp===null && s.count>0 && Object.keys(s.events).every(e=>prior.events[e])));
  assert.ok(b.sets.filter(s=>s.item==='Garchompite Z').every(s=>s.formOnMega==='Garchomp-Mega-Z'));
  assert.ok(b.sets.filter(s=>s.item==='Choice Scarf').every(s=>s.formOnMega===null));
  assert.equal(count('Expert Belt'),0);assert.equal(external.events['vr-1'].items['Expert Belt'],1); // observed elsewhere!
});
test('source dex mappings keep form, correct Mega item, base speed and post-Mega speed distinct',()=>{
  const {dex}=native();const basic={id:'garchomp',nature:'Timid',item:'Garchompite Z',ability:'Rough Skin',attacks:['Earth Power','Dragon Pulse','Power Gem','Protect']};
  const r=readSet(basic,dex);assert.equal(r.formOnMega,'Garchomp-Mega-Z');assert.equal(r.sp,null);
  assert.equal(dex.species.get('Garchomp').baseStats.spe,102);assert.equal(dex.species.get('Garchomp-Mega').baseStats.spe,92);
  assert.equal(dex.species.get(r.formOnMega).baseStats.spe,151);assert.equal(dex.species.get(r.formOnMega).abilities[0],'Levitate');
  assert.equal(readSet({...basic,item:'Garchompite'},dex).formOnMega,'Garchomp-Mega');
  assert.equal(readSet({...basic,id:'gible'},dex).formOnMega,null);
  assert.throws(()=>readSet({...basic,item:''},dex));assert.throws(()=>readSet({...basic,sp:{spe:32}},dex));
  assert.throws(()=>readSet({...basic,attacks:['Earth Power','Dragon Pulse','Protect','Protect']},dex));
});
test('full denominator and VR exclusion',()=>{
  assert.equal(Object.keys(prior.events).length,25);
  assert.equal(Object.values(prior.events).reduce((n,x)=>n+x.entries,0),1910);
  assert.equal(Object.values(prior.species).reduce((n,x)=>n+x.total,0),10944);
  assert.equal(prior.acceptedTeams,1824);
  assert.ok(Object.values(prior.events).every(e=>new URL(e.api).hostname==='play.limitlesstcg.com'));
  assert.deepEqual(Object.values(external.events).map(e=>[e.visibleGarchomp,e.items['Garchompite Z']]),[[43,21],[45,24]]);
});
test('ranked context is not a probability distribution over joint tournament sets',()=>{
  const ladder=require('./ranked-garchomp.json');assert.equal(ladder.regulation,'M-D');
  assert.equal(ladder.sampleSize,null);assert.equal(ladder.jointBuildEvidence,false);
  assert.equal(ladder.itemsPercent['Garchompite Z'],27.8);assert.equal(ladder.itemsPercent['Life Orb'],28.2);
  assert.equal(ladder.itemRanks['Garchompite Z'],2);assert.ok(Object.values(ladder.itemsPercent).reduce((a,b)=>a+b)<100);
  assert.equal(prior.species.garchomp.total,321);
});
