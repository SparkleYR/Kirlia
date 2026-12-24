'use strict';
// Evaluator-only structural worlds: never read old teacher outcome values,
// never ask a policy or step beyond the locked source prefix.
const crypto=require('node:crypto'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {create,context,getter,advance}=require('./audit.cjs');
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const ST=['hp','atk','def','spa','spd','spe'];
function stableMoveOrder(old,linked){
 const left=[...linked],out=Array(left.length).fill(null);
 for(let j=0;j<out.length&&j<old.length;j++){
  const i=left.findIndex(x=>id(x)===id(old[j]));if(i>=0){out[j]=left[i];left.splice(i,1);}
 }return out.map(x=>x||left.shift());
}
function pointsVariants(e){
 const base=Object.fromEntries(ST.map(k=>[k,e?.[k]||0])),ret=[];
 if(!Object.values(base).every(v=>Number.isInteger(v)&&v>=0&&v<=32)||Object.values(base).reduce((a,b)=>a+b,0)>66)return [];
 for(const direction of [-1,1]){
  const target=Math.max(0,Math.min(32,base.spe+direction*8)),d=target-base.spe;if(!d)continue;
  for(const k of ST.filter(k=>k!=='spe')){
   if(base[k]-d<0||base[k]-d>32)continue;ret.push({...base,spe:target,[k]:base[k]-d});break;
  }
 }return ret;
}
function proposals(g,cell,prior,dex){
 const i=1-cell.seat,orig=g.teams[i],from=cell.source_steps,order=from[0][i].match(/^team ([1-6]{4})$/)?.[1].split('').map(Number);
 if(!order||new Set(order).size!==4)throw Error('unexpected recorded team order');
 const all=[1,2,3,4,5,6].filter(n=>!order.slice(0,2).includes(n)),P=[];
 // Different hidden backline ordering/identity, preserve public leads. No
 // other historical raw command changed or retargeted.
 for(const a of all)for(const b of all)if(a!==b){
  const r=[...order.slice(0,2),a,b];if(eq(r,order))continue;
  P.push({kind:'alternate-bring',teams:g.teams,steps:[from[0].map((x,k)=>k===i?'team '+r.join(''):x),...from.slice(1)],description:{order:r}});
 }
 for(const n of order){
  const s=orig[n-1],family=id(dex.species.get(s.species).baseSpecies),rows=prior.species?.[family]?.sets||[];
  for(const [j,r] of rows.entries()){
   if(id(r.species)!==id(s.species)||orig.some((m,k)=>k!==n-1&&id(m.item)&&id(m.item)===id(r.item)))continue;
   const linked={...s,item:r.item,ability:r.ability,nature:r.nature||'Serious',moves:stableMoveOrder(s.moves,r.moves),evs:r.sp||s.evs};
   const variants=eq(linked,s)?pointsVariants(s.evs).map(evs=>({kind:'source-linked-speed-stress',row:{...linked,evs}})):[{kind:'source-linked-set',row:linked}];
   for(const x of variants){
    const t=structuredClone(g.teams);t[i][n-1]=x.row;
    P.push({kind:x.kind,teams:t,steps:from,description:{member:n,reference:family+'/'+j,count:r.count,natureSource:r.nature?'registered':'neutral assumption',spSource:r.sp?'registered':'explicit legal stress'}});
   }
  }
 }
 // Fresh hash order independent of any prior actor, teacher grid or winner.
 // Rotate which uncertainty class is tried first by the locked context id.
 const kinds=['alternate-bring','source-linked-set','source-linked-speed-stress'],rot=parseInt(sha(['teacher-7aa-new-pair-v1',cell.id]).slice(0,2),16)%3,
 rank=k=>(kinds.indexOf(k)-rot+3)%3;
 return P.sort((a,b)=>rank(a.kind)-rank(b.kind)||(b.description.count||0)-(a.description.count||0)||
 sha(['teacher-7aa-new-pair-v1',cell.id,a.description]).localeCompare(sha(['teacher-7aa-new-pair-v1',cell.id,b.description])));
}
function replay(owner,teams,seed,steps){
 const b=create(owner,teams,seed);for(const cmd of steps){let e;try{e=advance(owner,b,cmd);}catch(error){e='native source menu '+error.message;}if(e){b.destroy();return {reason:e};}}
 if(b.ended){b.destroy();return {reason:'terminal-before-source-root'};}return {battle:b};
}
function livingSignature(b,seat){
 // Only evaluator uses this for proving materially DISTINCT hidden worlds.
 // It must not enter action nomination/anchor choice or public training row.
 return sha(b.sides[1-seat].pokemon.filter(p=>!p.fainted&&p.hp>0).map(p=>({species:p.species.id,item:p.item,ability:p.ability,nature:p.set.nature,sp:p.set.evs,
  canMega:p.canMegaEvo,stats:p.storedStats,hp:p.hp,maxhp:p.maxhp,moves:p.moveSlots.map(m=>[m.id,m.pp,m.maxpp]),active:p.isActive})).sort((a,b)=>a.species.localeCompare(b.species)));
}
function prepare(owner,nativeRoot,source,audited,prior,maxTrials=80){
 const get=getter(nativeRoot),dex=owner.sim.Dex.mod('champions'),byAudit=new Map(audited.rows.map(r=>[r.id,r])),manifest=[];
 for(const g of source.groups)for(const cell of g.cells){
  const a=byAudit.get(cell.id);if(!a||a.base.status!=='observable-equivalent'){manifest.push({id:cell.id,split:cell.split,group:g.id,status:'base-prefix-diverged',trials:0});continue;}
  const base=replay(owner,g.teams,g.seed,cell.source_steps);assert(base.battle,'eligible source prefix no longer replays');
  const signatures=new Set(),sourceDescriptor=cell.archived_alternate&&sha([cell.archived_alternate.teams,cell.archived_alternate.steps]),proposal=proposals(g,cell,prior,dex);
  const reasons={};let chosen=null,trials=0;
  try{
   const root=context(owner,base.battle,get,cell.seat,g.teams[cell.seat]);assert.equal(root.digest,a.base.newPublic.contextDigest);assert(eq(root.legal,a.base.newPublic.exactRawLegal));
   const bs=livingSignature(base.battle,cell.seat);signatures.add(bs);
   if(cell.archived_alternate&&a.archivedPairStillEquivalent){
    const z=replay(owner,cell.archived_alternate.teams,g.seed,cell.archived_alternate.steps);assert(z.battle);
    try{signatures.add(livingSignature(z.battle,cell.seat));}finally{z.battle.destroy();}
   }
   const reason=x=>{reasons[x]=(reasons[x]||0)+1;};
   for(const p of proposal){
    if(trials++>=maxTrials){trials=maxTrials;break;}
    if(sha([p.teams,p.steps])===sourceDescriptor){reason('previous-archived-pair-excluded');continue;}
    try{
     if(!owner.team(p.teams[1-cell.seat]).valid){reason('invalid-source-team');continue;}
     const z=replay(owner,p.teams,g.seed,p.steps);
     if(!z.battle){reason(z.reason);continue;}
     try{
      const view=context(owner,z.battle,get,cell.seat,g.teams[cell.seat]),sig=livingSignature(z.battle,cell.seat);
      if(view.digest!==root.digest||!eq(view.ctx,root.ctx)||!eq(view.legal,root.legal)||!eq(view.request,root.request)){
       reason('public-own-request-menu-difference');continue;
      }
      if(signatures.has(sig)){reason('not-distinct-from-base-or-old-alternate');continue;}
      chosen={kind:p.kind,sourceDescription:p.description,teams:p.teams,steps:p.steps,contextDigest:view.digest,privateSyntheticSignature:sig};break;
     }finally{z.battle.destroy();}
    }catch(e){reason('native-structural-replay-error');}
   }
   manifest.push({id:cell.id,group:g.id,split:cell.split,seat:cell.seat,turn:cell.turn,status:chosen?'fresh-paired-public-source-ready':'no-fresh-observably-equivalent-pair',
    sourceDigest:root.digest,baseSignature:bs,trials,proposalCount:proposal.length,reasonCounts:reasons,alternate:chosen,
    futureSeedSchedule:a.futureSeedSchedule,nextStage:chosen?'await-qualified-public-anchor-and-common-slate':'abstain-or-reconstruct-fresh-group'});
  }finally{base.battle.destroy();}
 }
 return {schema:'teacher-regeneration-7aa-fresh-pair-source-only',pin:owner.runtime.revision,sourceArchives:source.sourceArchives,priorHash:sha(prior),rows:manifest};
}
if(require.main===module){const [s,a,p,native,adapter]=process.argv.slice(2),m=require(path.resolve(adapter)),owner=m.load(native,m.CANDIDATE);
 const out=prepare(owner,native,JSON.parse(fs.readFileSync(s)),JSON.parse(fs.readFileSync(a)),JSON.parse(fs.readFileSync(p)));process.stdout.write(JSON.stringify(out));}
module.exports={prepare,stableMoveOrder,pointsVariants,proposals,livingSignature,replay};
