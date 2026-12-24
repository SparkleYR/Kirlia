'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const B=require('./bring.cjs'),R=require('./regret.cjs');
const family=s=>s.startsWith('garchomp')?'garchomp':s;
const preview=['garchomp','rillaboom','primarina','heatran','whimsicott','kingambit'];
test('exhaustive legal bring identities 2 seen=6, 3 seen=3, 4 seen=1; Mega is same family',()=>{
 for(const [seen,total] of [[['garchompmegaz','rillaboom'],6],[['garchompmegaz','rillaboom','primarina'],3],[['garchompmegaz','rillaboom','primarina','heatran'],1]]){
  const z=B.enumerate({preview,seen,familyOf:family});assert(z.verified);assert.equal(z.total,total);assert(z.identities.every(i=>i.familySet.length===4&&new Set(i.familySet).size===4));
 }
 const x=B.enumerate({preview,seen:[{species:'garchompmegaz',fainted:true},{species:'rillaboom',active:true}],familyOf:family});
 assert.equal(x.total,6);assert(x.identities.every(i=>i.observed.find(x=>x.fainted).family==='garchomp')); // faint does not free a bring slot
 assert.equal(B.enumerate({preview,seen:['garchomp','garchompmegaz'],familyOf:family}).verified,false);
 assert.equal(B.enumerate({preview,seen:[],issues:['Illusion ambiguity']}).verified,false);
});
test('item compatibility exact linked-set assignment backtracks; absence/budget does not erase identity',()=>{
 const row=(sourceKey,registeredItem,weight,signature)=>({sourceKey,registeredItem,weight,signature});
 const z=B.assign({members:['a','b'],pools:[
  [row('a1','Leftovers',.9,'left'),row('a2','Choice Scarf',.5,'scarf')],
  [row('b1','Leftovers',1,'left')]
 ],maximum:1});
 assert.equal(z.assignments.length,1);assert.equal(z.assignments[0].rows[0].sourceKey,'a2');
 const truncated=B.assign({members:['a','b'],pools:[[row('a','Leftovers',1,'left')],[row('b','Leftovers',1,'left')]],maxVisited:1});
 assert.equal(truncated.status,'source-search-budget-exhausted');
 const s=B.enumerate({preview,seen:['garchomp','rillaboom']});const c=B.coverage(s,[{key:s.identities[0].key,worlds:[{id:'a'}]}]);assert.equal(c.total,6);assert.equal(c.represented,1);assert.equal(c.unknown.length,5);
});
function des(support=2,worlds=1){
 const identitySupport={verified:true,total:2,identities:[{key:'i1'},{key:'i2'}]};
 return R.design({identitySupport,representation:Array.from({length:support},(_,j)=>({key:'i'+(j+1),memberUnknown:[{family:'m',unknown:.3}],worlds:Array.from({length:worlds},(_,k)=>({id:'w'+k,priorWeight:k?1:3}))})),
  policies:['actor','independent'],seeds:[17,29],candidates:['anchor','C1','C2']});
}
function add(d,batch,c,outcomes){return R.accept(d,batch,{key:c.key,complete:true,candidates:d.candidates,outcomes});}
test('adaptive scheduling covers each legal identity-policy group first and refuses partial or mismatched batches',()=>{
 const d=des(2,2);let x=[],seen=new Set();
 for(let i=0;i<4;i++){const c=R.next(d,x);assert(c.breadth);seen.add(c.identity+'|'+c.policy);x=add(d,x,c,[0,1,0]);}
 assert.equal(seen.size,4);assert(!R.next(d,x).breadth);assert.throws(()=>R.accept(d,x,{key:R.next(d,x).key,complete:false,candidates:d.candidates,outcomes:[0,1,0]}));
 assert.throws(()=>R.accept(d,x,{key:R.next(d,x).key,complete:true,candidates:['anchor','C2','C1'],outcomes:[0,1,0]}));
 assert.throws(()=>R.accept(d,x,{key:R.next(d,x).key,complete:true,candidates:d.candidates,outcomes:[0,1,0],actualSeed:42}));
});
test('unknown identity remains pessimistic interval and blocks robust confidence despite beneficial represented cells',()=>{
 const d=des(1),records=[];let xs=records;for(let i=0;i<2;i++)xs=add(d,xs,R.next(d,xs),[0,1,0]);
 const z=R.summarize(d,xs);assert.equal(z.breadthComplete,false);assert.equal(z.confidence,'anchor');assert.equal(z.choices.mean,'C1');assert.equal(z.choices.minimax,'anchor');assert.equal(z.unrepresented.length,2);
});
test('opponent-policy-specific conflicting outcomes must not be collapsed to positive average',()=>{
 const d=des();let x=[];for(let i=0;i<4;i++){const c=R.next(d,x);x=add(d,x,c,c.policy==='actor'?[0,1,0]:[1,.5,1]);}
 const z=R.summarize(d,x);assert.equal(z.choices.mean,'C1');assert.equal(z.confidence,'anchor');assert.equal(z.classification,'policy-specific-tradeoff');
});
test('complete cross-policy robust regret and unresolved counterexample',()=>{
 const d=des();let x=[];for(let i=0;i<4;i++)x=add(d,x,R.next(d,x),[0,1,0]);
 assert.equal(R.summarize(d,x).confidence,'anchor');
 for(let i=0;i<4;i++)x=add(d,x,R.next(d,x),[0,1,0]);
 assert.equal(R.summarize(d,x).confidence,'C1');assert.equal(R.summarize(d,x).choices.minimax,'C1');
 let y=[];for(let i=0;i<4;i++)y=add(d,y,R.next(d,y),[null,1,null]);
 assert.equal(R.summarize(d,y).confidence,'anchor');assert.equal(R.summarize(d,y).alternatives[0].meanLower,0);
});
test('adaptive repeated seed does not upweight a single identity or world',()=>{
 const d=des(2,2);let a=[];
 for(let i=0;i<4;i++)a=add(d,a,R.next(d,a),[0,1,0]);
 const i=d.cells.find(c=>!c.breadth&&c.identity==='i1'&&c.policy==='actor'&&c.seedIndex===1&&c.worldIndex===0);
 a=add(d,a,i,[0,1,0]);
 assert.equal(R.summarize(d,a).alternatives[0].mean,1);
 const w=d.cells.find(c=>c.identity==='i1'&&c.policy==='actor'&&c.worldIndex===1&&c.seedIndex===0);
 a=add(d,a,w,[1,0,1]);
 const z=R.summarize(d,a);assert.equal(z.alternatives[0].groups.find(g=>g.identity==='i1'&&g.policy==='actor').mid,0);assert.equal(z.alternatives[0].mean,.75);
});
test('source adapter carries explicit unsupported identities, fainted original item clause and linked Mega form',()=>{
 const {fromBelief}=require('./source_support.cjs');
 const dex={species:{get:n=>({name:n,baseSpecies:n==='garchompmegaz'?'garchomp':n,isMega:n==='garchompmegaz'})},moves:{get:()=>({category:'Special'})}};
 const names=['garchomp','rillaboom','primarina','heatran','whimsicott','kingambit'],items=['Garchompite Z','Assault Vest','Leftovers','Sitrus Berry','Focus Sash','Life Orb'];
 const prior={species:{}},member={};
 for(const [i,n] of names.entries()){
  const base={species:n,item:items[i],ability:'A',nature:'Serious',moves:['A'],formOnMega:i===0?'garchompmegaz':null,sp:null};
  prior.species[n]={sets:[base]};member[n]={unknown:.3,entries:[{key:n+'/0',p:.7}],points:{[n+'/0']:[0,32]}};
 }
 const z=fromBelief({dex,prior,belief:{member,whole:{entries:[]}},preview:names,
 seen:[{species:'garchompmegaz',fainted:true},{species:'rillaboom',active:true}],maximumWorlds:1});
 assert.equal(z.support.total,6);assert.equal(z.coverage.represented,6);assert.equal(z.fullSourceAssignments,1);
 assert(z.representation.every(r=>r.worlds[0].members.some(m=>m.species==='garchompmegaz'&&m.fainted&&m.registeredItem==='Garchompite Z')));
 assert(z.representation.flatMap(r=>r.worlds).every(w=>new Set(w.registration.map(m=>m.registeredItem)).size===6&&w.members.length===4));
 assert(z.representation.flatMap(r=>r.worlds).flatMap(w=>w.members).every(m=>Object.values(m.sp).reduce((a,b)=>a+b,0)===66));
 // A 4-mon source conjunction can exist while an exact public-policy world
 // with a compatible full registered six cannot; no legal identity erased.
 member.heatran.entries=[];
 const u=fromBelief({dex,prior,belief:{member,whole:{entries:[]}},preview:names,
 seen:[{species:'garchompmegaz',fainted:true},{species:'rillaboom',active:true}],maximumWorlds:1});
 assert.equal(u.support.total,6);assert.equal(u.coverage.represented,0);assert.equal(u.coverage.unknown.length,6);
 assert.equal(u.representation.filter(r=>r.fourOnly?.represented).length,3);
});
test('hypothetical opponent policy frame stitches only public suffix and remaps original seat, never setup or private choices',()=>{
 const {stitched,frame}=require('./public_frame.cjs');
 const prefix=['|poke|p1|Regidrago, L50','|poke|p2|Primarina, L50','|switch|p1a: Regidrago|Regidrago, L50|100/100','|switch|p2a: Primarina|Primarina, L50|100/100','|-activate|p1a: Regidrago|ability: Dragon’s Maw|[of] p2a: Primarina','|turn|1'];
 const suffix=['|move|p1a: Primarina|Moonblast|p2a: Regidrago','|-damage|p2a: Regidrago|60/100','|turn|2'];
 const x=stitched({prefix,originalSeat:1,suffix,stableSlots:true});
 assert(x.includes('|poke|p1|Primarina, L50'));assert(x.includes('|-activate|p2a: Regidrago|ability: Dragon’s Maw|[of] p1a: Primarina'));
 assert.throws(()=>stitched({prefix,originalSeat:1,suffix:['|poke|p2|Hidden reserve'],stableSlots:true}),/setup/);
 assert.throws(()=>stitched({prefix,originalSeat:1,suffix:['|choice|p2|move 2'],stableSlots:true}),/spectator-only/);
 assert.throws(()=>stitched({prefix,originalSeat:1,suffix,stableSlots:false}),/slot remapping/);
 const own=Array.from({length:6},(_,i)=>({species:'m'+i})),ownRequest={side:{id:'p2'},active:[]};
 const f=frame({prefix,originalSeat:1,suffix,stableSlots:true,seat:1,ownRegistration:own,ownRequest,legal:['move 1, pass'],privateOpponent:{foo:1}});
 assert.deepEqual(Object.keys(f).sort(),['seat','public_prefix','own_registration','own_request','own_legal'].sort());
 assert.throws(()=>frame({prefix,originalSeat:1,suffix,stableSlots:true,seat:0,ownRegistration:own,ownRequest,legal:['move 1']}),/acting own/);
});

test('large unsupported conditional set mass does not authorize confidence even with all identity cells',()=>{
 const d=des();d.groups.forEach(g=>g.memberUnknown=[{family:'x',unknown:.95}]);let xs=[];
 while(R.next(d,xs))xs=add(d,xs,R.next(d,xs),[0,1,0]);
 assert.equal(R.summarize(d,xs).confidence,'anchor');assert.equal(R.summarize(d,xs).classification,'unsupported-identity-or-conditional-prior');
});
test('separate actual-label confidence gate needs cross-policy and cross-roster evidence, not one favorable archetype',()=>{
 const {assess}=require('./calibration.cjs');
 const rows=[];
 for(let i=0;i<8;i++)for(const p of ['actor','independent'])rows.push({key:i+'/'+p,group:'g'+i,policy:p,changed:true,status:'complete',anchor:[0,0],chosen:[1,1]});
 assert(assess({records:rows,expectedContexts:16}).licensed);
 const solo=rows.map((r,i)=>r.group==='g0'?r:{...r,changed:false,chosen:r.anchor});
 const z=assess({records:solo,expectedContexts:16});assert.equal(z.licensed,false);assert.equal(z.checks.concentration,false);
 const trade=rows.map(r=>r.policy==='actor'?r:{...r,anchor:[1,1],chosen:[0,0]});
 assert.equal(assess({records:trade,expectedContexts:16}).checks.bothPolicies,false);
 assert.equal(assess({records:rows.slice(0,-1),expectedContexts:16}).licensed,false);
});
