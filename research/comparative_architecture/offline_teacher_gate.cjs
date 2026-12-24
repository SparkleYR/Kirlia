'use strict';
// Pure schema and audit gate for a FUTURE offline teacher. No native runner,
// training, learned target generation or frozen artifact modification.
const {createHash}=require('node:crypto');
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const hash=x=>createHash('sha256').update(JSON.stringify(canon(x))).digest('hex');
function exact(obj,keys){
 if(!obj||JSON.stringify(Object.keys(obj).sort())!==JSON.stringify(keys.slice().sort()))throw Error('Unexpected feature/audit fields');
}
function prob(x){if(!Number.isFinite(x)||x<0||x>1)throw Error('Unbounded label/mass');return x;}
function rawMenu(menu){
 if(!Array.isArray(menu)||!menu.length||menu.some(x=>typeof x!=='string')||new Set(menu).size!==menu.length)throw Error('Missing exact own raw menu');
 return [...menu].sort();
}
function publicFeatures(f){
 exact(f,['schema','nativeRevision','grammarSha256','priorSha256','seat','publicPrefix','ownRegistration','ownVisibleRequest','ownPastCommands','rawMenu','unknownMass']);
 if(f.schema!=='public-information-state-v1'||f.nativeRevision!=='7aa073fb2e466ad984fa24619312f87e42543a46'||![0,1].includes(f.seat))throw Error('Mixed native/seat contract');
 if(f.grammarSha256!=='04cc3ac20adfb2c86ac203902383d01916b4ca5370641e1a2ae0b1d73b8f9bb3'||!(/^[0-9a-f]{64}$/).test(f.priorSha256))throw Error('Unqualified menu/prior');
 if(!Array.isArray(f.publicPrefix)||f.publicPrefix.some(x=>typeof x!=='string'||/^\|(?:split|request|choice|sideupdate|updatepoke|t:)\|/.test(x)))throw Error('Private or transport protocol in public feature');
 if(!Array.isArray(f.ownRegistration)||f.ownRegistration.length!==6||f.ownVisibleRequest?.side?.id!=='p'+(f.seat+1)||!Array.isArray(f.ownPastCommands))throw Error('Own registration/request/history required');
 prob(f.unknownMass);
 const visible={...structuredClone(f),rawMenu:rawMenu(f.rawMenu)};
 return {key:hash(visible),features:visible};
}
// audit sidecar stays private to evaluator. Terminal outcomes must come from
// complete qualified native games at equal policy budgets; a played fallback
// is okay and counted, but missing/censored cell is not a label. World keys are
// sidecar only. Omitted unknown mass gets a mathematically explicit [0,1]
// outcome envelope, rather than an invented particle.
function pairedTarget(features,sidecar){
 const pub=publicFeatures(features);exact(sidecar,['blockId','expectedCells','candidates','anchorCommand']);
 const expected=new Map();
 for(const c of sidecar.expectedCells){exact(c,['cellKey','weight']);if(expected.has(c.cellKey))throw Error('Duplicate matched cell');expected.set(c.cellKey,prob(c.weight));}
 if(!expected.size||Math.abs([...expected.values()].reduce((a,b)=>a+b,0)-1)>1e-9)throw Error('Known paired cell weights must sum to 1');
 const proposals=new Map();
 for(const candidate of sidecar.candidates){
  exact(candidate,['command','cells']);
  if(proposals.has(candidate.command)||!pub.features.rawMenu.includes(candidate.command))throw Error('Candidate outside qualified visible menu');
  const cells=new Map(),informationPolicy=new Map();
  for(const c of candidate.cells){
   exact(c,['cellKey','complete','outcome','witness']);
   if(cells.has(c.cellKey)||!expected.has(c.cellKey)||c.complete!==true)throw Error('Incomplete/unpaired/duplicate terminal cell; no teacher label');
   if(!Array.isArray(c.witness)||!c.witness.length||c.witness[0].nodeKey!==pub.key||c.witness[0].action!==candidate.command)throw Error('Root visible witness mismatch');
   for(const d of c.witness){
    exact(d,['nodeKey','menu','action']);
    const menu=rawMenu(d.menu);
    if(!menu.includes(d.action))throw Error('Policy selected absent raw command');
    if(d.nodeKey===pub.key&&hash(menu)!==hash(pub.features.rawMenu))throw Error('Root menu witness mismatch');
    const policy={menu:hash(menu),action:d.action};
    if(informationPolicy.has(d.nodeKey)&&JSON.stringify(informationPolicy.get(d.nodeKey))!==JSON.stringify(policy))throw Error('Strategy fusion / same public information key changed action or menu');
    informationPolicy.set(d.nodeKey,policy);
   }
   cells.set(c.cellKey,prob(c.outcome));
  }
  if(cells.size!==expected.size)throw Error('Missing paired terminal cell; no teacher label');
  proposals.set(candidate.command,cells);
 }
 const anchor=proposals.get(sidecar.anchorCommand);if(!anchor)throw Error('Paired incumbent required');
 const u=features.unknownMass;
 const labels=[...proposals].map(([command,vals])=>{
  const known=[...expected].reduce((a,[k,w])=>a+w*vals.get(k),0);
  const delta=[...expected].reduce((a,[k,w])=>a+w*(vals.get(k)-anchor.get(k)),0);
  return {command,knownOutcome:known,lower:(1-u)*known,upper:(1-u)*known+u,knownDelta:delta,deltaLower:command===sidecar.anchorCommand?0:(1-u)*delta-u,deltaUpper:command===sidecar.anchorCommand?0:(1-u)*delta+u};
 });
 labels.sort((a,b)=>b.deltaLower-a.deltaLower||a.command.localeCompare(b.command));
 const certified=labels[0].deltaLower>1e-9?labels[0].command:null;
 // Return only public features and aggregate paired labels, never sidecar
 // cell keys, latent world identities, native RNG or private trajectories.
 return {schema:'aggregate-paired-public-teacher-target-v1',publicKey:pub.key,features:pub.features,anchor:sidecar.anchorCommand,pairedCells:expected.size,labels,certified,abstain:!certified};
}
module.exports={publicFeatures,pairedTarget};
