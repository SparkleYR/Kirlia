'use strict';
// Historical synthetic teacher source migration only. No old teacher grids,
// labels, winners, future actions beyond a selected prefix, or new policy
// queries/outcomes. Strict exact source and observable-equivalence check.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {arenaLegal}=require('../../tools/recovery_menu.cjs');
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function canon(x){if(Array.isArray(x))return x.map(canon);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])]));return x;}
const same=(a,b)=>eq(canon(a),canon(b)),diff=(a,b)=>{const n=Math.max(a?.length||0,b?.length||0);for(let i=0;i<n;i++)if(a?.[i]!==b?.[i])return {index:i,old:a?.slice(i,i+4)||[],candidate:b?.slice(i,i+4)||[]};return null;};
function ownView(side){
 const pokemon=side.pokemon.map(m=>({species:m.species.id,baseSpecies:m.baseSpecies.id,types:[...m.getTypes()],hp:m.hp/m.maxhp,maxhp:m.maxhp,alive:!m.fainted&&m.hp>0,status:m.status,ability:m.ability,item:m.item,
 boosts:{...m.boosts},storedStats:{...m.storedStats},moves:m.moveSlots.map(x=>({id:x.id,pp:x.pp,maxpp:x.maxpp})),commanding:!!m.volatiles.commanding,fresh:m.activeMoveActions===0,stall:!!m.volatiles.stall,level:m.level,active:!!m.isActive}));
 const active_slots=side.active.map(m=>m?side.pokemon.indexOf(m):null),active_moves=side.activeRequest.active?.map(a=>a?.moves.map(m=>({id:m.id,pp:m.pp,maxpp:m.maxpp,disabled:!!m.disabled,target:m.target}))||null)||[];
 return {pokemon,active_slots,active_moves,request_state:side.requestState};
}
function getter(root){const extract=require(path.join(path.resolve(root),'dist/sim/battle.js')).extractChannelMessages;return b=>extract(b.log.join('\n'),[0])[0].filter(l=>l&&l!=='|'&&!l.startsWith('|t:|'));}
function create(owner,teams,seed){
 return new owner.sim.Battle({formatid:owner.format().id,seed:[881,seed,941,seed*1703%65536],send(){},p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])}});
}
function phase(b){return b.sides.map(s=>s.requestState||'');}
function legal(owner,b,i){return b.sides[i].requestState?arenaLegal(owner,b,i):[];}
function context(owner,b,get,seat,reg,menu=null){
 const ctx={seat,public_prefix:get(b),own_registration:structuredClone(reg),own:ownView(b.sides[seat])};
 const raw=menu??legal(owner,b,seat),request=structuredClone(b.sides[seat].activeRequest);
 return {ctx,legal:raw,request,digest:sha([ctx,request,[...raw].sort()])};
}
function advance(owner,b,command,menus=null){
 if(b.ended)return 'terminal-before-prefix';
 const ph=phase(b);
 for(let i=0;i<2;i++){
  if(!ph[i]){if(command[i]!=null)return 'unexpected-archived-command-seat-'+i;continue;}
  const l=menus?.[i]??legal(owner,b,i);if(!l.includes(command[i]))return 'archived-raw-command-not-legal-seat-'+i;
 }
 for(let i=0;i<2;i++)if(ph[i]&&!b.choose(b.sides[i].id,command[i]))return 'native-rejected-archived-command-seat-'+i;
 return null;
}
function sourceReplay({old,next,oldGet,nextGet,teams,seed,steps,cell}){
 const a=create(old,teams,seed),b=create(next,teams,seed),out={status:null,firstPublicDivergence:null,firstOwnRequestDivergence:null,firstOwnMenuDivergence:null,firstAnyMenuDivergence:null,firstPhaseDivergence:null,stepsApplied:0};
 let candidateAlive=true;
 try{
  for(let k=0;k<=steps.length;k++){
   if(!candidateAlive){
    if(k<steps.length){const err=advance(old,a,steps[k]);if(err)throw Error('Archived OLD source invalid: '+cell.id+' '+err);}
    continue;
   }
   const x=oldGet(a),y=nextGet(b),phA=phase(a),phB=phase(b);
   if(!out.firstPublicDivergence&&!eq(x,y))out.firstPublicDivergence={step:k,...diff(x,y)};
   if(!eq(phA,phB)||a.ended!==b.ended){
    out.firstPhaseDivergence={step:k,old:phA,candidate:phB,oldEnded:a.ended,candidateEnded:b.ended};out.status='phase-diverged';candidateAlive=false;
    if(k<steps.length){const err=advance(old,a,steps[k]);if(err)throw Error('OLD invalid after candidate divergence '+err);}
    continue;
   }
   let aa=[],bb=[];
   // Only acting native own requests are compared. Other seat legal menu
   // difference is evaluator integrity metadata, never passed to a policy.
   for(let i=0;i<2;i++){
    aa[i]=legal(old,a,i);
    try{bb[i]=legal(next,b,i);}catch(e){out.status='candidate-native-menu-unsupported';out.menuError=e.message;bb[i]=null;candidateAlive=false;}
    if(bb[i]&&!eq([...aa[i]].sort(),[...bb[i]].sort())){
     const z={step:k,seat:i,oldOnly:aa[i].filter(c=>!bb[i].includes(c)),candidateOnly:bb[i].filter(c=>!aa[i].includes(c))};
     if(!out.firstAnyMenuDivergence)out.firstAnyMenuDivergence=z;
     if(i===cell.seat&&!out.firstOwnMenuDivergence)out.firstOwnMenuDivergence=z;
    }
   }
   if(!same(a.sides[cell.seat].activeRequest,b.sides[cell.seat].activeRequest)&&!out.firstOwnRequestDivergence)out.firstOwnRequestDivergence={step:k,oldDigest:sha(canon(a.sides[cell.seat].activeRequest)),candidateDigest:sha(canon(b.sides[cell.seat].activeRequest))};
   if(k===steps.length)break;
   const e=advance(old,a,steps[k],aa);if(e)throw Error('Invalid archived old source '+cell.id+' '+e);
   if(!candidateAlive)continue;
   const z=advance(next,b,steps[k],bb);
   if(z){out.status=z;out.stopStep=k;candidateAlive=false;}
   else out.stepsApplied++;
  }
  const actualOld=context(old,a,oldGet,cell.seat,teams[cell.seat]);
  assert.equal(a.turn,cell.turn,'archived turn mismatch');
  assert(eq(actualOld.ctx,cell.context),'archived public own source context differs '+cell.id);
  assert(eq(actualOld.legal,cell.legal),'archived raw menu differs '+cell.id);
  assert.equal(actualOld.digest,cell.source_digest,'archived own request digest differs '+cell.id);
  assert(actualOld.legal.includes(cell.source_incumbent),'historical source actor command absent');
  out.oldVerified=true;out.oldContextDigest=actualOld.digest;out.oldLegalCount=actualOld.legal.length;
  if(candidateAlive&&!b.ended){
   let y;
   try{y=context(next,b,nextGet,cell.seat,teams[cell.seat]);}
   catch(e){out.status='candidate-native-final-context-unsupported';out.finalError=e.message;return out;}
   out.candidateContextDigest=y.digest;out.candidateLegalCount=y.legal.length;
   out.equality={public:!out.firstPublicDivergence&&eq(actualOld.ctx.public_prefix,y.ctx.public_prefix),
    ownRegistration:same(actualOld.ctx.own_registration,y.ctx.own_registration),own:same(actualOld.ctx.own,y.ctx.own),
    ownRequest:!out.firstOwnRequestDivergence&&same(actualOld.request,y.request),
    rawLegal:!out.firstOwnMenuDivergence&&eq([...actualOld.legal].sort(),[...y.legal].sort()),
    originalOwnMenuOrder:eq(actualOld.legal,y.legal),turn:a.turn===b.turn,phase:eq(phase(a),phase(b))};
   const checked=['public','ownRegistration','own','ownRequest','rawLegal','turn','phase'];
   if(!out.firstPhaseDivergence&&checked.every(k=>out.equality[k])){
    out.status='observable-equivalent';
    // Eligible source metadata only. The old incumbent, old slate and old
    // query/rollout seeds are not propagated into future selection.
    out.newPublic={context:y.ctx,ownRequest:y.request,exactRawLegal:y.legal,contextDigest:y.digest};
   }else if(!out.status)out.status='observed-context-diverged';
  }else if(!out.status)out.status='candidate-terminal-or-unavailable';
  return out;
 }finally{a.destroy();b.destroy();}
}
function scheduledSeeds(sourceHashes,cell){
 const namespace='teacher-regenerate-7aa-v1-independent-future';
 if(!['train','calibrate','evaluate'].includes(cell.split))throw Error('missing preserved historical split for seed domain');
 const blocks=Array.from({length:16},(_,block)=>{
  const bytes=crypto.createHash('sha256').update(JSON.stringify([namespace,sourceHashes,cell.id,cell.split,block])).digest();
  return {block,policyStratum:block%2,rng:[0,2,4,6].map(i=>bytes.readUInt16BE(i)),continuationSalt:bytes.readUInt32BE(8)};
 });
 return blocks;
}
function audit(source,old,next,oldPath,nextPath){
 const oldGet=getter(oldPath),nextGet=getter(nextPath),out=[];
 for(const g of source.groups)for(const c of g.cells){
  const base=sourceReplay({old,next,oldGet,nextGet,teams:g.teams,seed:g.seed,steps:c.source_steps,cell:c});
  const alt=c.archived_alternate?sourceReplay({old,next,oldGet,nextGet,teams:c.archived_alternate.teams,seed:g.seed,steps:c.archived_alternate.steps,cell:c}):null;
  const pairEligible=base.status==='observable-equivalent'&&alt?.status==='observable-equivalent'&&
   same(base.newPublic.context,alt.newPublic.context)&&same(base.newPublic.ownRequest,alt.newPublic.ownRequest)&&eq([...base.newPublic.exactRawLegal].sort(),[...alt.newPublic.exactRawLegal].sort());
  const ok=base.status==='observable-equivalent';
  out.push({id:c.id,group:g.id,split:g.split,turn:c.turn,seat:c.seat,rev:c.rev,base,archivedAlternate:alt,archivedPairStillEquivalent:!!pairEligible,
   migrationEligibility:ok?'eligible-public-prefix-source-only':'abstain-or-generate-fresh-group',
   nextLabelStage:ok?'await-qualified-anchor-and-fresh-world-selection':'blocked-public-source-diverged',
   futureSeedSchedule:ok?scheduledSeeds(source.sourceArchives,c):null});
  console.error(c.id,base.status,alt?.status??'archive-no-alt',!!pairEligible);
 }
 // Source prefix migration does not generate labels or train a model.
 return {schema:'teacher-7aa-commander-prefix-audit-1',oldNative:old.runtime.revision,candidateNative:next.runtime.revision,sourceArchives:source.sourceArchives,groups:source.groups.length,contexts:out.length,rows:out};
}
if(require.main===module){
 const [source,oldPath,nextPath,adapter]=process.argv.slice(2),x=require(path.resolve(adapter)),old=x.load(oldPath,x.OLD),next=x.load(nextPath,x.CANDIDATE);
 const r=audit(JSON.parse(fs.readFileSync(source)),old,next,oldPath,nextPath);process.stdout.write(JSON.stringify(r));
}
module.exports={sourceReplay,audit,scheduledSeeds,create,context,getter,advance,legal};
