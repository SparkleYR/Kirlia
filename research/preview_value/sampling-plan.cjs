'use strict';
// Metadata-only prospective teacher cost manifest. This cannot by itself
// qualify a provider or produce labels; require separate exact scope parity
// receipt recorded by the teacher-validation worker before any execution.
const {createHash}=require('node:crypto'),hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const PIN='7aa073fb2e466ad984fa24619312f87e42543a46',PART=['fit','cal','assessment'],POL=['actor','independent'],SEED={fit:[21101,50321],cal:[31741,55109],assessment:[40709,60209]},REGEX=/^[0-9a-f]{64}$/;
const raw=x=>typeof x==='string'&&/^[1-6]{4}$/.test(x)&&new Set(x).size===4,canon=x=>[...x].sort().join('|');
function combo(xs,n){return n===0?[[]]:n<0||n>xs.length?[]:xs.flatMap((v,i)=>combo(xs.slice(i+1),n-1).map(a=>[v,...a]));}
function build(roots,qualification,{excludedRoster=[],excludedEvent=[],excludedAccount=[],fitCostPilot=false}={}){
 if(!Array.isArray(roots)||!roots.length)throw Error('fresh source group manifest required');
 if(fitCostPilot&&(roots.length!==2||roots.some(r=>r.partition!=='fit')||new Set(roots.map(r=>r.cluster)).size!==2))throw Error('cost pilot requires exactly two independent fit-only groups');
 // Receipt identity/provenance preflight only. The detached teacher validation
 // worker independently verifies actual full-game action and menu parity.
 if(!qualification||qualification.native!==PIN||qualification.fullGameParity!==true||!REGEX.test(qualification.receiptSha||'')||!qualification.providers||!POL.every(p=>REGEX.test(qualification.providers[p]||''))||!Array.isArray(qualification.scopeKeys)||!qualification.scopeKeys.every(x=>REGEX.test(x)))throw Error('separate corrected detached full-game scope qualification required');
 const ex={rosterKeys:new Set(excludedRoster),eventKeys:new Set(excludedEvent),accountKeys:new Set(excludedAccount)},domains=new Map(),clusters=new Map(),ids=new Set(),planned=[],cost={fit:{rows:0,games:0,pairs:0},cal:{rows:0,games:0,pairs:0},assessment:{rows:0,games:0,pairs:0}};
 const sorted=[...roots].sort((a,b)=>hash(['preview-teacher-root-order-v1',a.rootId]).localeCompare(hash(['preview-teacher-root-order-v1',b.rootId])));
 for(const [ri,r] of sorted.entries()){
  if(typeof r.rootId!=='string'||!r.rootId||ids.has(r.rootId)||!PART.includes(r.partition)||!['synthetic','event'].includes(r.scope)||typeof r.cluster!=='string'||!r.cluster||!REGEX.test(r.scopeKey||'')||!qualification.scopeKeys.includes(r.scopeKey))throw Error('duplicate, unknown split or unqualified exact native teacher scope');ids.add(r.rootId);
  if(clusters.has(r.cluster)&&clusters.get(r.cluster)!==r.partition)throw Error('shared cluster across split');clusters.set(r.cluster,r.partition);
  if(!Array.isArray(r.rosterKeys)||r.rosterKeys.length!==2||r.rosterKeys[0]===r.rosterKeys[1]||!Array.isArray(r.eventKeys)||!Array.isArray(r.accountKeys))throw Error('both participant grouping identifiers required');
  if(r.scope==='event'&&(!r.eventKeys.length||!r.accountKeys.length))throw Error('event/account source exclusion required');
  const group=r.partition+'|'+r.cluster;for(const k of ['rosterKeys','eventKeys','accountKeys'])for(const v of r[k]){if(typeof v!=='string'||!v||ex[k].has(v)||(domains.has(k+'|'+v)&&domains.get(k+'|'+v)!==group))throw Error('previous or cross-cluster source overlap');domains.set(k+'|'+v,group);}
  if(!Array.isArray(r.previewFamilies)||r.previewFamilies.length!==6||new Set(r.previewFamilies).size!==6||r.previewFamilies.some(x=>typeof x!=='string'||!/^[a-z0-9]+$/.test(x))||!raw(r.anchor)||!Array.isArray(r.candidates)||r.candidates.length!==5||r.candidates[0]!==r.anchor||new Set(r.candidates).size!==5||!r.candidates.every(raw))throw Error('raw public candidate portfolio invalid');
  const identity=combo(r.previewFamilies,4).map(canon),by=new Map();
  for(const q of r.scenarios??[]){if(!raw(q.opponentOrder)||typeof q.world!=='string'||!q.world||!REGEX.test(q.sourceHypothesisSha||''))throw Error('unverified source representation context');const members=[...q.opponentOrder].map(n=>r.previewFamilies[+n-1]);if(canon(members)!==q.identity||members.slice(0,2).join('|')!==q.lead)throw Error('raw identity/lead context mismatch');const a=by.get(q.identity)||[];a.push(q);by.set(q.identity,a);}
  if(by.size!==15||identity.some(f=>by.get(f)?.length!==2||new Set(by.get(f).map(q=>q.world)).size!==2||new Set(by.get(f).map(q=>q.lead)).size!==2))throw Error('teacher root lacks all identities and two distinct represented source/lead contexts');
  const contexts=[];let selected=identity;
  if(fitCostPilot){
   const salt=f=>hash(['preview-teacher-cost-pilot-identities-v1',r.rootId,f]),dist=(a,b)=>a.split('|').filter(f=>!b.split('|').includes(f)).length;
   selected=[...identity].sort((a,b)=>salt(a).localeCompare(salt(b))).slice(0,1);
   while(selected.length<3){selected.push(identity.filter(f=>!selected.includes(f)).sort((a,b)=>Math.min(...selected.map(k=>dist(b,k)))-Math.min(...selected.map(k=>dist(a,k)))||salt(a).localeCompare(salt(b)))[0]);}
  }
  for(const [j,f] of identity.entries()){if(!selected.includes(f))continue;const qs=[...by.get(f)].sort((a,b)=>a.world.localeCompare(b.world));for(const [w,q] of qs.entries())for(const [pi,policy] of POL.entries()){
   const alternative=r.partition==='fit'?[r.candidates[1+(ri+j+w*2+pi)%4]]:r.candidates.slice(1),seedSalt=parseInt(hash(['preview-teacher-paired-seed-v1',r.rootId,f,q.world,q.lead,policy]).slice(0,8),16)%65536;
   const seeds=SEED[r.partition].map(x=>(x+seedSalt)%65536),ctx={identity:f,world:q.world,sourceHypothesisSha:q.sourceHypothesisSha,opponentOrder:q.opponentOrder,lead:q.lead,policy,anchor:r.anchor,alternatives:alternative,seeds,seats:[0,1],contextId:hash([r.rootId,f,q.world,q.opponentOrder,policy])};
   // Stock reused only among alternatives at the exact same hidden scope,
   // raw opposing order, seed, seat and policy pairing.
   contexts.push(ctx);cost[r.partition].rows+=alternative.length;cost[r.partition].pairs+=alternative.length*4;cost[r.partition].games+=(1+alternative.length)*4;
  }}
  planned.push({rootId:r.rootId,partition:r.partition,scope:r.scope,cluster:r.cluster,rosterKeys:r.rosterKeys,eventKeys:r.eventKeys,accountKeys:r.accountKeys,scopeKey:r.scopeKey,representedIdentities:15,scheduledIdentities:selected,contexts});
 }
 const groups=Object.fromEntries(PART.map(p=>[p,[...clusters].filter(([_,v])=>v===p).length]));
 return {schema:'preview-teacher-prospective-label-plan-v1',stage:fitCostPilot?'fit-only-cost-pilot-no-calibration':'full-prospective-graph',native:PIN,qualificationReceipt:qualification.receiptSha,providerHashes:qualification.providers,planSeedBases:SEED,groups,cost,rows:planned,meaning:'prospective complete terminal pair schedules, no outcomes or actual opponent choices; actual assessment public decisions must be locked before any held labels'};
}
module.exports={build,SEED,PIN};
