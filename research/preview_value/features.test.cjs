'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./features.cjs'),N=require('./native-stats.cjs'),G=require('../preview_breadth/game-request.cjs'),P=require('../preview_terminal_dag/panel.json');
test('native exact 7aa registered base and conditional Mega-Z/ordinary form speed callback parity (no outcome labels)',()=>{const native=N.open();try{
 const ro=P.groups.find(r=>r.tag==='Garchomp').variants[0],index=ro.findIndex(x=>G.dex.species.get(x.species).id==='garchomp');assert(index>=0);
 for(const item of ['Garchompite Z','Garchompite','Choice Scarf']){
  const team=structuredClone(ro);team[index].item=item;
  // Mechanic control must satisfy real Item Clause: relocate existing holder
  // of the test item to a distinct ordinary legal item, don't skip Scarf.
  const clash=team.find((m,j)=>j!==index&&G.dex.toID(m.item)===G.dex.toID(item));
  if(clash)clash.item=['Sitrus Berry','Leftovers','Focus Sash','Clear Amulet','Life Orb'].find(x=>!team.some(m=>G.dex.toID(m.item)===G.dex.toID(x)));
  const v=G.owner.team(team);assert(v.valid,v.problems.join(';'));const desc=F.describe(native.dex,native.stats,{...v.team[index],spSource:'own-exact'}),b=G.battle([v.team,v.team],171,false);
  try{const p=b.p1.pokemon[index];assert.equal(desc.stats[0].spe,p.storedStats.spe);assert.equal(desc.stats[0].hp,p.maxhp);
   if(item==='Choice Scarf'){assert.equal(desc.forms.length,1);assert.equal(desc.feat.item_scarf,1);continue;}
   assert.equal(desc.forms[1].id,item.endsWith(' Z')?'garchompmegaz':'garchompmega');
   const o=[index+1,...Array.from({length:6},(_,j)=>j+1).filter(j=>j!==index+1).slice(0,3)].join('');assert(b.choose('p1','team '+o)&&b.choose('p2','team '+o));const m=b.p1.active[0];assert(b.actions.runMegaEvo(m));assert.equal(m.species.id,desc.forms[1].id);assert.equal(desc.stats[1].spe,m.storedStats.spe);
  }finally{b.destroy();}
 }
 }finally{native.close();}});
test('stable paired feature schema, exact same preview equals zero, raw lead/backline order matters, source metadata does not become a feature',()=>{const n=N.open();try{const own=P.groups[0].variants[0],p=P.groups[1],h={kind:'source-linked-hypothesis',registration:p.variants[0],sourceRefs:p.species};
 const ctx={dex:n.dex,statFn:n.stats,ownRegistration:own,hypothetical:h,publicOpponentSpecies:p.species,candidate:'1234',anchor:'1234',opponentOrder:'2134',provider:'actor'};
 const z=F.features(ctx);assert(z.x.every(v=>v===0));assert.equal(z.names.length,z.x.length);assert.equal(new Set(z.names).size,z.names.length);
 const x=F.features({...ctx,candidate:'2134'});assert.equal(x.featureHash,z.featureHash);assert(x.x.some(v=>v!==0));
 const dirty=structuredClone(h);dirty.registration.forEach(m=>{m.count=1000000;m.events={laterOutcome:99};m.sourceKey='arbitrary-index';});assert.deepEqual(F.features({...ctx,candidate:'2134',hypothetical:dirty}),x);
 assert.throws(()=>F.features({...ctx,actualHiddenOpponent:p.variants[2]}),/unexpected/);assert.throws(()=>F.features({...ctx,hypothetical:{...h,actualWin:1}}));
 assert.throws(()=>F.features({...ctx,publicOpponentSpecies:[...p.species].reverse()}),/incompatible/);
 const bad=structuredClone(h);bad.registration[2].moves=[];assert.throws(()=>F.features({...ctx,hypothetical:bad}),/incomplete/);const bad2=structuredClone(h);bad2.registration[2].item=bad2.registration[1].item;assert.throws(()=>F.features({...ctx,hypothetical:bad2}),/duplicate/);
 }finally{n.close();}});
