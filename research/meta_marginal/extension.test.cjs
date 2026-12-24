'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {runtime,team}=require('../../tools/offline_arena.cjs'),{analyzeMarginal}=require('./extension.cjs'),{selectTeam,snapshot,CASES}=require('./campaign.cjs'),{build}=require('./build_catalog.cjs');
const catalog=require('./catalog.json');
let o=runtime();const own=team(o,require('../../src/python/kirlia/resources/md-practice.json').paste);
o.sim.Dex.mod('champions').species.get('Garchomp');
const find=(s,f,l)=>CASES.find(x=>x[0]===s&&x[1]===f&&x[2]===l);
function fixture(s,f,l,evolve=false){const c=find(s,f,l),x=selectTeam(o,c);return snapshot(o,own,x.team,0,evolve);}
const plain=x=>{const {elapsedMs,...rest}=x;return rest;};
const fact=(x,l)=>x.marginalFacts.find(v=>v.slot==='p2a'&&v.label===l);
test('catalog deterministically built from positive missing marginal labels and no joint sets',()=>{
 assert.deepEqual(build(),catalog);assert.equal(catalog.selected,99);assert.equal(catalog.eligible,103);
 for(const r of Object.values(catalog.species))for(const f of r.facts){assert.ok(f.reportedPercent>0);assert.ok(r.facts.length<=5);assert.ok(!Object.hasOwn(f,'moves'));assert.ok(!Object.hasOwn(f,'registrationCount'));}
});
test('source-backed Terrain Extender mechanic matches actual native duration without inferring the current hidden item',()=>{
 for(const sp of ['Rillaboom','Indeedee-F']){
  const x=fixture(sp,'held_item','Terrain Extender'),a=analyzeMarginal(x.ctx),f=fact(a,'Terrain Extender');
  assert.equal(f.evidence,'listed marginal; joint unknown');assert.equal(f.visibility,'unrevealed; listed marginal only');
  assert.equal(x.truth.terrainDuration,8);const c=f.conditional.conditions.find(k=>k.field===x.truth.terrain);assert.equal(c.ordinary,5);assert.equal(c.ifItemActiveAtCreation,8);
  assert.equal(a.ruledOut.length,0);assert.ok(!Object.hasOwn(f,'remainingTimer'));
 }
 const b=fixture('Rillaboom','held_item','Assault Vest');assert.equal(b.truth.terrainDuration,5);
});
test('intrinsic item and nature ranges cover actual controlled native Speed',()=>{
 for(const [s,c,l] of [['Staraptor','held_item','Choice Scarf'],['Tyranitar','held_item','Choice Scarf'],['Staraptor','stat_alignment','Brave']]){
  const x=fixture(s,c,l),f=fact(analyzeMarginal(x.ctx),l);assert.ok(f);
  assert.ok(f.conditional.range.min<=x.truth.actualSpeed&&f.conditional.range.max>=x.truth.actualSpeed);
 }
});
test('Quick Claw hook affects fractional order not Speed and proc is not certain',()=>{
 const x=fixture('Regidrago','held_item','Quick Claw'),f=fact(analyzeMarginal(x.ctx),'Quick Claw');
 assert.equal(f.conditional.kind,'fractional-order');assert.ok(!f.conditional.range);
 const hook=o.sim.Dex.mod('champions').items.get('Quick Claw').onFractionalPriority,claw={hasAbility:()=>false};
 const forced={randomChance:()=>true,add(){}},failed={randomChance:()=>false,add(){}};
 assert.equal(hook.call(forced,0,claw,null,{category:'Special'}),.1);
 assert.equal(hook.call(forced,1,claw,null,{category:'Special'}),undefined);
 assert.equal(hook.call(failed,0,claw,null,{category:'Special'}),undefined);
});
test('source Mega reveals, current held item or consumed item contradict alternative present items without changing baseline',()=>{
 const x=fixture('Staraptor','held_item','Staraptite',true),a=analyzeMarginal(x.ctx);
 assert.match(x.truth.species,/Mega/);assert.ok(!a.marginalFacts.some(v=>v.slot==='p2a'&&v.category==='held_item'));
 const y=fixture('Staraptor','held_item','Choice Scarf');
 const revealed={...y.ctx,publicLines:[...y.ctx.publicLines,'|-item|p2a: Staraptor|Choice Scarf']};
 const a2=analyzeMarginal(revealed);assert.ok(fact(a2,'Choice Scarf'));assert.ok(!fact(a2,'Iron Ball'));assert.match(fact(a2,'Choice Scarf').visibility,/public current item/);
 const gone=analyzeMarginal({...revealed,publicLines:[...revealed.publicLines,'|-enditem|p2a: Staraptor|Choice Scarf|[from] move: Knock Off']});
 assert.ok(!gone.marginalFacts.some(v=>v.slot==='p2a'&&v.category==='held_item'));
 const suppressed=analyzeMarginal({...y.ctx,publicLines:[...y.ctx.publicLines,'|-fieldstart|move: Magic Room']});
 assert.match(fact(suppressed,'Choice Scarf').effect,/suppression/);
});
test('public-only prefix invariant to actual hidden item changes, no insertion into tournament hypotheses',()=>{
 const c=find('Staraptor','held_item','Choice Scarf'),f=selectTeam(o,c);
 const other=structuredClone(f.team);other[0].item=f.baseCounterfactual;
 const a=snapshot(o,own,f.team),b=snapshot(o,own,other);
 assert.notEqual(a.truth.item,b.truth.item);assert.deepEqual(a.ctx.publicLines,b.ctx.publicLines);assert.deepEqual(a.ctx.ownRequest,b.ctx.ownRequest);
 assert.deepEqual(plain(analyzeMarginal({...a.ctx,hiddenTruth:a.truth})),plain(analyzeMarginal({...b.ctx,hiddenTruth:b.truth})));
 const x=analyzeMarginal(a.ctx);assert.ok(!('hypotheses'in x));assert.ok(!('damage'in x));assert.ok(!x.marginalFacts.some(v=>v.registeredItem||v.registrationCount));
});
test('replacement, finished and wrong-seat private inputs withheld',()=>{
 const x=fixture('Staraptor','held_item','Choice Scarf');
 assert.equal(analyzeMarginal({...x.ctx,ownRequest:{...x.ctx.ownRequest,forceSwitch:[true,false]}}).marginalFacts.length,0);
 assert.equal(analyzeMarginal({...x.ctx,publicLines:[...x.ctx.publicLines,'|win|Opponent']}).phase,'finished');
 assert.throws(()=>analyzeMarginal({...x.ctx,ownRequest:{side:{id:'p2'}}}),/Wrong seat/);
 assert.throws(()=>analyzeMarginal({...x.ctx,publicLines:[...x.ctx.publicLines,'|split|p2']}),/Private channel/);
});
test('Iron Ball range is native-checked; selected move and interaction properties correspond to native hooks',()=>{
 const c=['Staraptor','held_item','Iron Ball','rare','speed'],r=selectTeam(o,c),x=snapshot(o,own,r.team);
 const f=fact(analyzeMarginal(x.ctx),'Iron Ball');assert.equal(f.conditional.multiplier,.5);
 assert.ok(f.conditional.range.min<=x.truth.actualSpeed&&f.conditional.range.max>=x.truth.actualSpeed);
 const d=o.sim.Dex.mod('champions'),ctx={chainModify:x=>x,debug(){}};
 const hp=d.abilities.get('Heatproof');assert.equal(hp.onSourceModifyAtk.call(ctx,100,null,null,{type:'Fire'}),.5);
 assert.equal(hp.onSourceModifySpA.call(ctx,100,null,null,{type:'Water'}),undefined);
 const reckless=d.abilities.get('Reckless');assert.deepEqual(reckless.onBasePower.call(ctx,100,null,null,{recoil:[1,3]}),[4915,4096]);
 assert.equal(reckless.onBasePower.call(ctx,100,null,null,{}),undefined);
 const sash=d.items.get('Focus Sash').onDamage;
 assert.equal(sash.call({},200,{hp:120,maxhp:120,useItem:()=>true},null,{effectType:'Move'}),119);
 assert.equal(sash.call({},200,{hp:119,maxhp:120,useItem:()=>true},null,{effectType:'Move'}),undefined);
 const f2=fact(analyzeMarginal(fixture('Grimmsnarl','move','Scary Face').ctx),'Scary Face');
 assert.equal(f2.conditional.speedStageChangeIfApplied,-2);assert.equal(f2.conditional.basePriority,0);
});
test('physical swap follows public identity, swallowed actors and out-of-sample species never imply impossibility',()=>{
 const x=fixture('Staraptor','held_item','Choice Scarf');
 const a=analyzeMarginal({...x.ctx,publicLines:[...x.ctx.publicLines,'|swap|p2a: Staraptor|1']});
 assert.ok(a.marginalFacts.some(v=>v.species==='Staraptor'&&v.slot==='p2b'&&v.label==='Choice Scarf'));
 const sg=analyzeMarginal({publicLines:['|switch|p1a: Salamence|Salamence, L50|100/100','|switch|p2a: Dondozo|Dondozo, L50|100/100','|switch|p2b: Tatsugiri|Tatsugiri, L50|100/100','|turn|1','|-activate|p2b: Tatsugiri|ability: Commander|[of] p2a: Dondozo'],ownRegistration:own,owner:o});
 assert.ok(!sg.marginalFacts.some(v=>v.slot==='p2b'));
 const unknown=analyzeMarginal({publicLines:['|switch|p1a: Salamence|Salamence, L50|100/100','|switch|p2a: Emolga|Emolga, L50|100/100','|turn|1'],ownRegistration:own,owner:o});
 assert.equal(unknown.marginalFacts.length,0);assert.equal(unknown.ruledOut.length,0);assert.match(unknown.unknown[0],/unknown/);
});
