'use strict';
// Research-only counterexample. Both native runtimes independently pass retention;
// snapshot/observer bridge may lose the observed carried boost. No production edit.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {runtime,FORMAT,publicLines}=require('../../tools/offline_arena.cjs');
const {normalize,reduce}=require('../../tools/recovery_projection.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
function probe(){
 const o=runtime(),d=o.sim.Dex.mod('champions'),set=(species,ability,item,moves)=>({species,ability,item,nature:'Modest',evs:{hp:32,spa:32,spe:2},moves,level:50});
 const own=[set('Incineroar','Blaze','Sitrus Berry',['Flare Blitz','Protect']),set('Sylveon','Pixilate','Leftovers',['Protect']),
 set('Sneasler','Unburden','White Herb',['Protect']),set('Kingambit','Defiant','Black Glasses',['Protect'])];
 const foe=[set('Heatran','Flash Fire','Heatranite',['Flamethrower','Protect']),set('Primarina','Liquid Voice','Mystic Water',['Hyper Voice','Protect']),
 set('Whimsicott','Prankster','Focus Sash',['Protect']),set('Rillaboom','Grassy Surge','Assault Vest',['Fake Out'])];
 const b=new o.sim.Battle({formatid:FORMAT,seed:[1,2,3,4],send(){},p1:{name:'Student',team:structuredClone(own)},p2:{name:'Opponent',team:structuredClone(foe)}});
 let w,z;
 try{
  assert(b.choose('p1','team 1234'));assert(b.choose('p2','team 1234'));
  const inc=b.p1.active[0],h=b.p2.active[0];b.actions.useMove('Flare Blitz',inc,{target:h});assert(h.volatiles.flashfire);assert(b.actions.runMegaEvo(h));assert(h.volatiles.flashfire);
  const p=publicLines(b),norm=normalize(p),view=reduce(d,norm.lines,0,own),r=view.records.p2.heatranmega;
  assert(r&&r.active);const data={own:own.slice(0,2),opponent:[{...foe[0],species:'Heatran-Mega',ability:'Water Compaction'},foe[1]]};
  for(const side of ['own','opponent'])data[side]=data[side].map(m=>({...m,moves:m.moves.map(d.toID?.bind(d)||String)}));
  // Dex mod may not expose toID in all revisions; normalize known names only.
  for(const side of ['own','opponent'])data[side]=data[side].map(m=>({...m,moves:m.moves.map(x=>String(x).toLowerCase().replace(/[^a-z0-9]/g,''))}));
  const ledger={turn:view.turn,field:view.field,sides:view.sides,pokemon:{own:{},opponent:{}}};
  for(const [side,s] of [['own','p1'],['opponent','p2']])for(const rec of Object.values(view.records[s]))if(rec.active)ledger.pokemon[side][rec.species]={hp:rec.hp,status:rec.status,boosts:rec.boosts,volatiles:rec.volatiles};
  w=createPosition(o,data,ledger);
  const known=structuredClone(ledger);known.pokemon.opponent.heatranmega.volatiles.flashfire={turn:view.turn};
  z=createPosition(o,data,known);
  const damage=g=>{
   const m=g.p2.active[0],t=g.p1.active[1],move=g.dex.getActiveMove('flamethrower');move.willCrit=false;
   g.setActiveMove(move,m,t);g.randomizer=n=>n;return g.actions.getDamage(m,t,move,true);
  };
  return {schema:'kirlia.md.flashfire-projection-audit.v1',nativePin:'362d3972f02ecc7a1cf69de7d4415e37754202df',
   nativeFireBoostLog:p.filter(l=>/Flash Fire|Heatran has Mega|\|-mega\|.*Heatran|detailschange.*Heatran-Mega/i.test(l)),
   nativeCurrentAbility:h.ability,nativeBoostRetained:!!h.volatiles.flashfire,
   reducerPublicVolatileKeys:Object.keys(r.volatiles).sort(),snapshotFromPublicLedgerBoost:!!w.p2.active[0].volatiles.flashfire,
   snapshotEvenWithCanonicalObservedKeyBoost:!!z.p2.active[0].volatiles.flashfire,
   nativeNoncriticalHighRoll:damage(b),snapshotNoncriticalHighRoll:damage(w),canonicalSnapshotNoncriticalHighRoll:damage(z),
   scope:'Controlled known legal sets in test harness; public reducer receives only own team and spectator prefix. No production correction; compare one Fire hit with identical declared stats, status and target, not a full range.'};
 }finally{b.destroy();w?.destroy();z?.destroy();}
}
if(require.main===module){const result=probe(),dest=process.argv[2];if(dest)fs.writeFileSync(dest,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));}
module.exports={probe};
