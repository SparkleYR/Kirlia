'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {analyze}=require('../../research/meta_engine/engine.cjs');
const {runtime}=require('../../tools/offline_arena.cjs');
let owner;try{owner=runtime();}catch(e){if(process.env.KIRLIA_REQUIRE_MD)throw e;}
const check=(name,fn)=>test(name,{skip:owner?false:'requires pinned local M-D simulator'},fn);
const dex=owner?.sim.Dex.mod('champions');
const mk=(species,item,ability,nature,moves,sp=null,formOnMega=null,count=1)=>({species,item,ability,nature,moves,sp,formOnMega,count,events:{test:count}});
const S=[
 mk('Garchomp','Garchompite Z','Rough Skin','Modest',['Draco Meteor','Earth Power','Protect'],null,'Garchomp-Mega-Z',11),
 mk('Garchomp','Garchompite','Rough Skin','Jolly',['Dragon Claw','Earthquake','Protect'],null,'Garchomp-Mega'),
 mk('Garchomp','Choice Scarf','Rough Skin','Jolly',['Dragon Claw','Earthquake','Rock Slide']),
 mk('Whimsicott','Focus Sash','Prankster','Timid',['Tailwind','Moonblast','Protect']),
 mk('Farigiraf','Sitrus Berry','Armor Tail','Bold',['Helping Hand','Trick Room','Protect']),
 mk('Regidrago','Choice Scarf','Dragon’s Maw','Modest',['Dragon Energy','Dragon Pulse','Earth Power']),
 mk('Froslass','Froslassite','Cursed Body','Timid',['Blizzard','Protect','Shadow Ball'],null,'Froslass-Mega'),
 mk('Sneasler','White Herb','Unburden','Jolly',['Fake Out','Close Combat','Dire Claw','Protect']),
 mk('Dondozo','Leftovers','Unaware','Adamant',['Order Up','Earthquake','Protect']),
 mk('Tatsugiri','Focus Sash','Commander','Timid',['Muddy Water','Icy Wind','Protect'])
];
function prior(rows=S){const species={};for(const s of rows){const id=dex.toID(dex.species.get(s.species).baseSpecies),r=species[id]??={total:0,sets:[]};r.total+=s.count;r.sets.push(s);}return {species};}
const six=[{species:'Salamence',ability:'Intimidate',item:'Salamencite',nature:'Timid',evs:{spa:32,spe:32,hp:2},moves:['Draco Meteor','Hyper Voice','Protect','Tailwind']},{species:'Primarina',ability:'Liquid Voice',item:'Mystic Water',nature:'Modest',evs:{hp:32,spa:32,spd:2},moves:['Moonblast','Hyper Voice','Protect','Haze']},{species:'Rillaboom',ability:'Grassy Surge',item:'Assault Vest',nature:'Adamant',evs:{hp:32,atk:32,spe:2},moves:['Fake Out','Grassy Glide','Wood Hammer','High Horsepower']},{species:'Sneasler',ability:'Unburden',nature:'Jolly',item:'White Herb',evs:{atk:32,spe:32,hp:2},moves:['Protect','Dire Claw','Close Combat','Fake Out']}];
function ctx(foes=['Garchomp','Whimsicott'],extras=[],props={}){
 const ours=props.ours||six.slice(0,2).map(x=>x.species);
 const publicLines=[...ours.map((s,i)=>'|switch|p1'+'ab'[i]+': '+s+'|'+s+', L50|100/100'),...foes.map((s,i)=>'|switch|p2'+'ab'[i]+': '+s+'|'+s+', L50|100/100'),'|turn|1',...extras];
 return {publicLines,ownRegistration:six,ownRequest:{side:{id:'p1'},active:ours.map(s=>s==='Salamence'?{canMegaEvo:'Salamence-Mega'}:{})},prior:prior(props.rows),seat:0,owner};
}
const forecast=(...args)=>analyze(ctx(...args));
const damage=(a,actor,move,target)=>a.damage.filter(r=>r.actor===actor&&r.move===move&&r.target===target);
check('M-D form/equipment conditional speeds use native nature and Champions stat points without double-adding 20',()=>{
 const a=forecast();assert.equal(a.hypotheses.filter(x=>x.species==='garchomp').length,5);
 assert.equal(a.coverage.registrations.p2a.compatible,13);
 for(const [form,item,min,max] of [['garchompmegaz','garchompitez',171,203],['garchomp','garchompitez',122,154],['garchompmega','garchompite',123,158],['garchomp','choicescarf',201,253]]){
  const h=a.hypotheses.find(r=>r.form===form&&r.item===item);
  assert.deepEqual(h.speed,{min,max});
 }
 assert(a.speed.some(r=>r.label.includes('Garchomp-Mega-Z')&&r.note.includes('Salamence-Mega (189)')&&r.note.includes('can overlap')));
 assert.equal(dex.species.get('Garchomp-Mega-Z').baseStats.spe,151);
 assert(a.scenarios.some(x=>x.includes('resolves Tailwind (priority +1)')));
});
check('native revealed Mega narrows hypotheses and leaves base/other stone impossible for this unchanged field',()=>{
 const a=forecast(undefined,['|detailschange|p2a: Garchomp|Garchomp-Mega-Z, L50','|-mega|p2a: Garchomp|Garchomp|Garchompite Z','|turn|2']);
 const hs=a.hypotheses.filter(x=>x.slot==='p2a');assert.equal(hs.length,1);assert.equal(hs[0].form,'garchompmegaz');assert.equal(hs[0].formSource,'observed');assert.equal(hs[0].ability,'levitate');
 assert.deepEqual(hs[0].speed,{min:171,max:203});
});
check('Trick Room preserves true speed and inverts bracket order only; active Tailwind and paralysis use native integer rounding',()=>{
 const a=forecast(undefined,['|-sidestart|p2: Them|move: Tailwind','|-status|p2a: Garchomp|par','|-fieldstart|move: Trick Room','|turn|2']);
 assert(a.confirmed.some(x=>x.includes('does not reverse priority')));
 const z=a.hypotheses.find(h=>h.form==='garchompmegaz');assert.deepEqual(z.speed,{min:171,max:203});
 assert(a.speed.some(r=>r.label.includes('Mega-Z')&&r.note.includes('after Salamence (167)')));
});
check('Helping Hand + Dragon Energy is a conditional native two-Pokémon line, Primarina is not hit by Dragon',()=>{
 const a=forecast(['Regidrago','Farigiraf']);
 const cells=damage(a,'regidrago','dragonenergy','salamence');assert(cells.length>=2);
 assert(cells.find(r=>r.helpingHand).max>cells.find(r=>!r.helpingHand).max);
 assert(damage(a,'regidrago','dragonenergy','primarina').every(r=>r.min===0&&r.max===0));
 assert(a.scenarios.some(s=>s.includes('Helping Hand')&&s.includes('Dragon Energy')));
 assert(a.unknown.every(s=>!s.startsWith('Native projection withheld')));
});
check('Fake Out first action, dynamic Grassy Glide priority, and Armor Tail side protection',()=>{
 const a=forecast(['Sneasler','Farigiraf'],['|-fieldstart|move: Grassy Terrain|[from] ability: Grassy Surge|[of] p1a: Rillaboom'],{ours:['Rillaboom','Primarina']});
 const f=damage(a,'sneasler','fakeout','rillaboom');assert(f.some(r=>r.priority===3&&r.max>0));
 const g=damage(a,'rillaboom','grassyglide','sneasler');assert(g.some(r=>r.priority===1&&r.max===0));
 const a2=forecast(['Sneasler','Farigiraf'],['|move|p2a: Sneasler|Protect|p2a: Sneasler','|-singleturn|p2a: Sneasler|Protect','|upkeep','|turn|2']);
 assert(a2.ruledOut.some(s=>s.includes('Fake Out')));assert(a2.possible.some(s=>s.includes('1/3')));
 assert(!damage(a2,'sneasler','fakeout','salamence').length);
});
check('native form change and new Snow Warning alter Wood Hammer; immunity includes Mega Z Levitate',()=>{
 const a=forecast(['Froslass','Garchomp'],[],{ours:['Rillaboom','Primarina']});
 const base=damage(a,'rillaboom','woodhammer','froslass'),mega=damage(a,'rillaboom','woodhammer','froslassmega');
 assert(mega.length&&base.length);assert(Math.max(...mega.map(x=>x.max))<Math.max(...base.map(x=>x.max)));
 assert(damage(a,'rillaboom','highhorsepower','garchompmegaz').some(x=>x.max===0));
});
check('Commander cannot be picked as a separate damage receiver or autonomous attacker',()=>{
 const a=forecast(['Dondozo','Tatsugiri'],['|-activate|p2b: Tatsugiri|ability: Commander|[of] p2a: Dondozo']);
 assert(a.ruledOut.some(x=>x.includes('cannot act or be hit separately')));
 assert(!a.damage.some(x=>x.target==='tatsugiri'||x.actor==='tatsugiri'));
 assert(damage(a,'primarina','hypervoice','dondozo').length);
});
check('removed/non-covered sets abstain instead of classifying legal reality as impossible',()=>{
 const a=forecast(['Garchomp'],['|move|p2a: Garchomp|Swords Dance|p2a: Garchomp','|turn|2']);
 assert.equal(a.hypotheses.length,0);assert.equal(a.damage.length,0);assert(a.unknown.some(x=>x.includes('No default set')));assert(!a.ruledOut.some(x=>x.includes('Swords Dance')));
});
check('only public prefix and correct own request: hidden choice, unrevealed EVs and future seed are not inputs',()=>{
 const c=ctx(['Garchomp']);const run=extra=>{const {elapsedMs,...answer}=analyze({...c,...extra});return answer;};
 const x=run({opponentRegistration:{item:'Choice Scarf'},privateSeed:4}), y=run({opponentRegistration:{item:'Garchompite Z'},privateSeed:8});assert.deepEqual(x,y);
 assert.throws(()=>analyze({...c,ownRequest:{side:{id:'p2'}}}),/non-owner/);
 assert.throws(()=>analyze({...c,publicLines:[...c.publicLines,'|split|p2']}),/Private channel/);
 assert.deepEqual(c.publicLines,ctx(['Garchomp']).publicLines);
});
check('public White Herb loss keeps Unburden, removes item, rejects incompatible registered item without exposing a hidden set',()=>{
 const rows=[...S,mk('Sneasler','Focus Sash','Unburden','Jolly',['Fake Out','Close Combat','Dire Claw','Protect'])];
 const a=forecast(['Sneasler'],['|move|p2a: Sneasler|Close Combat|p1a: Salamence','|-enditem|p2a: Sneasler|White Herb','|-clearnegativeboost|p2a: Sneasler','|turn|2'],{rows});
 const hs=a.hypotheses;assert.equal(hs.length,1);assert.equal(hs[0].item,'');assert.equal(hs[0].registeredItem,'whiteherb');assert.deepEqual(hs[0].speed,{min:308,max:378});
});
check('breakpoint, replacement, and no attack forecast after outcome',()=>{
 const a=forecast();assert(a.speed.some(r=>r.note.includes('19 Speed points first exceeds Salamence-Mega at 189 (tie at 18)')));
 const c=ctx();assert.equal(analyze({...c,ownRequest:{...c.ownRequest,forceSwitch:[true,false]}}).damage.length,0);
 assert.equal(analyze({...c,publicLines:[...c.publicLines,'|win|Trainer']}).phase,'finished');
});
check('two independent actual native matches: different opponent item/EVs and RNG have indistinguishable public-prefix output',()=>{
 const {publicLines,team,FORMAT}=require('../../tools/offline_arena.cjs');
 const own=team(owner,require('../../src/python/kirlia/resources/md-practice.json').paste);
 const hidden=flip=>[
  {species:'Garchomp',item:flip?'Garchompite Z':'Choice Scarf',ability:'Rough Skin',nature:flip?'Modest':'Jolly',evs:flip?{spe:32,spa:32,hp:2}:{spe:0,atk:32,def:32,hp:2},moves:flip?['Draco Meteor','Earth Power','Protect']:['Dragon Claw','Earthquake','Rock Slide']},
  {species:'Whimsicott',item:'Focus Sash',ability:'Prankster',nature:'Timid',moves:['Tailwind','Protect','Moonblast']},
  ...own.filter(s=>!['Garchomp','Whimsicott'].includes(s.species)).slice(0,4)
 ];
 function startup(flip){
  const fixed=xs=>xs.map(s=>({...structuredClone(s),level:50,gender:dex.species.get(s.species).gender||'M'}));
  const b=new owner.sim.Battle({formatid:FORMAT,seed:flip?[3,5,7,9]:[1,1,1,1],send(){},p1:{name:'Student',team:fixed(own)},p2:{name:'Opponent',team:fixed(hidden(flip))}});
  try{
   assert(b.choose('p1','team 1234'));assert(b.choose('p2','team 1234'));
   const lines=publicLines(b).filter(l=>!l.startsWith('|t:|'));
   const request=structuredClone(b.p1.activeRequest);return {lines,request};
  }finally{b.destroy();}
 }
 const a=startup(false),b=startup(true);
 assert.deepEqual(a.lines,b.lines);assert.deepEqual(a.request,b.request);
 const result=x=>{const {elapsedMs,...rest}=analyze({publicLines:x.lines,ownRegistration:own,ownRequest:x.request,seat:0,prior:prior(),owner});return rest;};
 assert.deepEqual(result(a),result(b));
});
