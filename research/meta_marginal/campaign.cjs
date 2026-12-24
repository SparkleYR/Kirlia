'use strict';
// Controlled offline native synthetics + matched registered cases. Testing a field
// does not create source observations or train an action policy.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os'),crypto=require('node:crypto');
const {runtime,FORMAT,team,publicLines}=require('../../tools/offline_arena.cjs');
const {analyzeMarginal}=require('./extension.cjs');
const prior=require('../meta_only/observed-sets.json'),r=require('../meta_only/registration-teams.json'),catalog=require('./catalog.json');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const CASES=[
 ['Rillaboom','held_item','Terrain Extender','rare','duration'],
 ['Indeedee-F','held_item','Terrain Extender','rare','duration'],
 ['Staraptor','held_item','Choice Scarf','rare','speed'],
 ['Tyranitar','held_item','Choice Scarf','rare','speed'],
 ['Regidrago','held_item','Quick Claw','rare','order'],
 ['Grimmsnarl','move','Scary Face','rare','move'],
 ['Staraptor','stat_alignment','Brave','rare','speed'],
 ['Staraptor','ability','Reckless','rare','ability'],
 ['Sinistcha','ability','Heatproof','rare','ability'],
 ['Gengar','held_item','Focus Sash','rare','item'],
 ['Salamence','move','Heat Wave','rare','move'],
 ['Froslass','held_item','Focus Sash','rare','item'],
 ['Garchomp','held_item','Garchompite Z','source','form'],
 ['Garchomp','held_item','Choice Scarf','source','speed'],
 ['Froslass','held_item','Froslassite','source','form'],
 ['Staraptor','held_item','Staraptite','source','form'],
 ['Regidrago','held_item','Choice Scarf','source','speed'],
 ['Rillaboom','held_item','Assault Vest','source','duration'],
 ['Sneasler','held_item','White Herb','source','item']
];
function selectTeam(owner,c){
 const [species,category,label,type,mechanic]=c,field={held_item:'item',ability:'ability',stat_alignment:'nature'}[category];
 const exact=Object.values(prior.species).flatMap(b=>b.sets).filter(s=>id(s.species)===id(species));
 const target=id(label);
 assert.equal(exact.some(s=>category==='move'?s.moves.map(id).includes(target):id(s[field])===target),type==='source');
 // deterministic first complete legal source registration whose focal slot can
 // support this single-field intervention; no searching outcomes.
 for(const t of r.teams){
  const mons=t.sets.map(({family,index})=>prior.species[family].sets[index]);
  const idx=mons.findIndex(x=>id(x.species)===id(species));
  if(idx<0)continue;const f=mons[idx];
  if(type==='source'&&(category==='move'?!f.moves.map(id).includes(target):id(f[field])!==target))continue;
  const base=m=>({species:m.species,item:m.item,ability:m.ability,nature:m.nature,moves:[...m.moves],level:50,evs:{hp:2,atk:32,spe:32}});
  const raw=mons.map(base);const focus=raw.splice(idx,1)[0];
  // Avoid a second entry-trigger terrain setter during the duration tests.
  const partner=raw.findIndex(m=>!['rillaboom','indeedeef','indeedee','pinchurchin','tapu','weezinggalar'].some(k=>id(m.species).startsWith(k)));
  if(partner<0)continue;raw.unshift(raw.splice(partner,1)[0]);raw.unshift(focus);
  const alts=[];if(type==='rare'&&category==='move'){
   for(let k=0;k<4;k++){const x=structuredClone(raw);x[0].moves[k]=label;alts.push(x);}
  }else{const x=structuredClone(raw);if(type==='rare')x[0][field]=label;alts.push(x);}
  for(const x of alts){
   const v=owner.team(x);if(!v.valid||v.team.length!==6)continue;
   return {team:v.team,event:t.event,baseCounterfactual:field?f[field]:f.moves};
  }
 }throw Error('No legal fixture for '+c.join('/'));
}
function snapshot(owner,our,foe,seat=0,evolve=false){
 const d=owner.sim.Dex.mod('champions'), fixed=xs=>xs.map(s=>({...structuredClone(s),level:50,gender:d.species.get(s.species).gender||'M'}));
 const b=new owner.sim.Battle({formatid:FORMAT,seed:[1,2,3,4],send(){},p1:{name:'Student',team:fixed(our)},p2:{name:'Opponent',team:fixed(foe)}});
 try{
  assert.equal(b.choose('p1','team 1234'),true);assert.equal(b.choose('p2','team 1234'),true);
  if(evolve)assert.equal(b.actions.runMegaEvo(b.p2.active[0]),true);
  const m=b.p2.active[0], truth={species:m.species.name,item:id(m.set.item),currentItem:m.item,ability:m.ability,nature:id(m.set.nature),moves:m.moveSlots.map(x=>x.id),
   actualSpeed:m.getStat('spe'),terrain:b.field.terrain,terrainDuration:b.field.terrainState?.duration||null,
   canMega:id(m.canMegaEvo)};
  const request=structuredClone(b.p1.activeRequest),lines=publicLines(b);
  return {ctx:{publicLines:lines,ownRegistration:our,ownRequest:request,seat,prior,owner},truth};
 }finally{b.destroy();}
}
function baseValues(a,category){
 const xs=a.hypotheses.filter(x=>x.slot==='p2a');
 const key={held_item:'registeredItem',ability:'registeredAbility',stat_alignment:'nature'}[category];
 return new Set(category==='move'?xs.flatMap(x=>x.moves||[]):xs.map(x=>x[key]).filter(Boolean));
}
function run(){
 const o=runtime(),own=team(o,require('../../src/python/kirlia/resources/md-practice.json').paste);
 // Frozen engine lives in the integrated research checkout, not modified here.
 const enginePath=process.env.KIRLIA_META_ENGINE||path.join(__dirname,'../meta_engine/engine.cjs');
 const {analyze}=require(path.resolve(enginePath));
 const rows=[];
 // Warm native Dex/runtime once outside timing; both arms receive identical prefix.
 o.sim.Dex.mod('champions').species.get('Garchomp');
 for(const c of CASES){
  const [species,category,label,type,mechanic]=c,fixture=selectTeam(o,c),{ctx,truth}=snapshot(o,own,fixture.team);
  assert.equal(id(truth.species),id(species));
  const k={held_item:'item',ability:'ability',stat_alignment:'nature'}[category];assert(category==='move'?truth.moves.includes(id(label)):truth[k]===id(label));
  const tb=performance.now(),base=analyze(ctx),baselineMs=performance.now()-tb;
  const te=performance.now(),ext=analyzeMarginal(ctx),sidecarMs=performance.now()-te;
  const existing=baseValues(base,category),added=ext.marginalFacts.filter(x=>x.slot==='p2a'&&x.category===category),values=new Set([...existing,...added.map(x=>x.id)]);
  const match=added.find(x=>x.id===id(label));
  assert.equal(ext.ruledOut.length,0);
  const numeric={};
  if(mechanic==='speed'){
   const spans=base.hypotheses.filter(x=>x.slot==='p2a'&&x.form===id(species)&&x.speed).map(x=>x.speed);
   const lo=spans.length?Math.min(...spans.map(x=>x.min)):null,hi=spans.length?Math.max(...spans.map(x=>x.max)):null;
   numeric.nativeSpeed=truth.actualSpeed;numeric.baselineEnvelope=spans.length?[lo,hi]:null;
   numeric.baselineContains=lo!==null&&lo<=truth.actualSpeed&&hi>=truth.actualSpeed;
   const span=match?.conditional.range;numeric.sidecarIntrinsicRange=span?[span.min,span.max]:null;
   numeric.sidecarContains=!!span&&span.min<=truth.actualSpeed&&span.max>=truth.actualSpeed;
   numeric.combinedContains=numeric.baselineContains||numeric.sidecarContains;
  }
  if(mechanic==='duration'){
   numeric.nativeInitialTerrain=truth.terrain;numeric.nativeInitialTerrainDuration=truth.terrainDuration;
   const cond=match?.conditional.conditions?.find(x=>x.field===truth.terrain);
   numeric.conditionContains=!!cond&&cond.ifItemActiveAtCreation===truth.terrainDuration;
   // Existing public ledger intentionally keeps unknown 5/8 possibility.
   numeric.baselineFieldTexts=base.confirmed.filter(x=>x.startsWith('Field:'));
  }
  rows.push({species,category,label,type,mechanic,event:fixture.event,baselineCovers:existing.has(id(label)),augmentedCovers:values.has(id(label)),
   sidecarCovers:!!match,baselineDistinctLabels:existing.size,augmentedDistinctLabels:values.size,sidecarFactsWholeField:ext.marginalFacts.length,registeredItem:truth.item,currentItem:truth.currentItem,
   baselineMs,sidecarMs,combinedMs:baselineMs+sidecarMs,newRuledOut:ext.ruledOut.length,numeric});
  console.log(type,species,label,'coverage',existing.has(id(label)),values.has(id(label)),'ms',baselineMs.toFixed(0),sidecarMs.toFixed(2));
 }
 const latency=k=>{const a=rows.map(x=>x[k]).sort((x,y)=>x-y);return {median:a[Math.floor(a.length/2)],p95:a[Math.ceil(.95*a.length)-1],max:a[a.length-1]};};
 const result={schema:'kirlia.md.meta-marginal-controlled-campaign.v1',scope:'Single-field native legal controls, not actual recorded opponent builds. Rare focal field absent from full frozen prior; one deterministic legal intervention per case. Match initial public state only; no win claim. Same source registrations used as matched controls.',
  cpu:os.cpus()[0]?.model,enginePath:'frozen meta-engine analyze API',engineSourceSha256:crypto.createHash('sha256').update(fs.readFileSync(path.resolve(enginePath))).digest('hex'),catalogSha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'catalog.json'))).digest('hex'),nativeRevision:'362d3972f02ecc7a1cf69de7d4415e37754202df',cases:rows,summary:Object.fromEntries(['rare','source'].map(type=>{
   const q=rows.filter(x=>x.type===type);return [type,{cases:q.length,baseline:q.filter(x=>x.baselineCovers).length,augmented:q.filter(x=>x.augmentedCovers).length,sidecar:q.filter(x=>x.sidecarCovers).length,meanLabelWidthBaseline:q.reduce((n,x)=>n+x.baselineDistinctLabels,0)/q.length,meanLabelWidthAugmented:q.reduce((n,x)=>n+x.augmentedDistinctLabels,0)/q.length}];
  })),latency:{baseline:latency('baselineMs'),sidecar:latency('sidecarMs'),combined:latency('combinedMs')}};
 return result;
}
if(require.main===module){const dest=process.argv[2];if(!dest)throw Error('output path required');fs.writeFileSync(dest,JSON.stringify(run(),null,2)+'\n');}
module.exports={selectTeam,snapshot,CASES};
