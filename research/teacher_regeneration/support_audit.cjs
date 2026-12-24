'use strict';
// Structural source support audit ONLY. Evaluator compares known synthetic
// registrations with declassified public source hypotheses; exact private
// synthetic membership is never supplied to the belief/source generator.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fromBelief}=require('../policy_regret/source_support.cjs');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const ST=['hp','atk','def','spa','spd','spe'];
const signature=r=>[id(r.species),id(r.item),id(r.ability),id(r.nature),[...r.moves.map(id)].sort().join('/')].join('|');
function rawCatalog(prior,registrations,o){
 const member={},known=new Map();
 for(const [f,fact] of Object.entries(o.facts)){
  const rows=(prior.species[f]?.sets||[]).map((r,i)=>({...r,key:f+'/'+i})).filter(r=>
   id(r.species)===fact.species&&fact.forms.every(x=>id(r.formOnMega)===x)&&fact.moves.every(x=>r.moves.map(id).includes(x))&&fact.items.every(x=>id(r.item)===x)&&fact.abilities.every(x=>id(r.ability)===x));
  const sum=rows.reduce((a,b)=>a+b.count,0);
  member[f]={unknown:null,entries:rows.map(r=>({key:r.key,p:sum?r.count/sum:0})),points:Object.fromEntries(rows.map(r=>[r.key,r.sp?[r.sp.spe]:Array.from({length:33},(_,i)=>i)]))};
  known.set(f,new Set(rows.map(r=>r.key)));
 }
 const k=[...o.keys].sort().join('|'),whole=registrations.filter(r=>r.sets.map(s=>s.family).sort().join('|')===k&&r.sets.every(s=>known.get(s.family)?.has(s.family+'/'+s.index)));
 return {member,whole:{unknown:null,entries:whole.map(r=>({key:r.sets.map(s=>s.family+'/'+s.index).sort().join('|'),p:1/whole.length}))}};
}
function actualFour(teams,steps,seat,family,confirmed){
 const order=steps[0][1-seat].slice(5).split('').map(Number),full=teams[1-seat],members=order.map(n=>full[n-1]);
 const four=members.map(m=>family(m.species)).sort(),hidden=four.filter(f=>!confirmed.includes(f)).sort();
 return {full,members,four,hidden};
}
function evaluateActual(prior,belief,actual,family){
 // Evaluator-only coverage labels, no policy action or outcome. Exact source
 // linked set signature ignores unreported stat spreads, separately checks SP.
 const source=team=>team.map(m=>{
  const f=family(m.species),entries=belief.member[f]?.entries||[];
  const matches=entries.filter(e=>{const [fam,i]=e.key.split('/'),r=prior.species[fam]?.sets?.[+i];return r&&signature(r)===signature(m);});
  const point=matches.some(e=>belief.member[f].points?.[e.key]?.includes(m.evs?.spe??0));
  const entire=matches.some(e=>{const [fam,i]=e.key.split('/'),r=prior.species[fam].sets[+i];return !r.sp||ST.every(k=>(r.sp[k]||0)===(m.evs?.[k]||0));});
  return {family:f,linkedSet:matches.length>0,speedPointAllowed:point,fullSpreadCompatible:entire};
 });
 return {four:source(actual.members),six:source(actual.full)};
}
function normalizeSupport(s){
 const u=s.representation||[];
 return {identity:s.coverage,totalFullAssignments:s.fullSourceAssignments??0,fullSourceIdentityWorlds:u.filter(r=>r.worlds.length).length,
  broughtFourOnly:u.filter(r=>r.fourOnly?.represented).length,
  unsupportedReasons:u.filter(r=>!r.worlds.length).map(r=>({key:r.key,reason:r.reason,fourOnly:r.fourOnly??null})),
  representedSetWorlds:u.reduce((a,r)=>a+r.worlds.length,0)};
}
function run({owner,source,audit,pairs,prior,registrations,beliefCore,reserveSupport}){
 const dex=owner.sim.Dex.mod('champions'),family=n=>id(dex.species.get(n).baseSpecies);
 const train=registrations.filter(r=>prior.events[r.event].date<='2026-12-10'),
  cal=registrations.filter(r=>prior.events[r.event].date>='2026-12-11'&&prior.events[r.event].date<='2026-12-13'),
  model=beliefCore.compile(dex,prior,train),calibration=beliefCore.calibrate(model,cal,dex,prior);
 const a=new Map(audit.rows.map(r=>[r.id,r])),p=new Map(pairs.rows.map(r=>[r.id,r])),rows=[];
 for(const g of source.groups)for(const cell of g.cells){
  const z=a.get(cell.id),pair=p.get(cell.id),seat=cell.seat;
  if(z.base.status!=='observable-equivalent'){rows.push({id:cell.id,split:g.split,status:'migration-diverged-no-support-audit'});continue;}
  const ctx=z.base.newPublic.context,lines=ctx.public_prefix,sup=reserveSupport({dex,publicLines:lines,seat});
  if(sup.status==='unknown'){rows.push({id:cell.id,split:g.split,status:'unverified-public-identity',reason:sup.reason});continue;}
  const confirmed=sup.confirmed.map(family),legalCombos=sup.possible.map(x=>x.map(family).sort().join('|'));
  const b=actualFour(g.teams,cell.source_steps,seat,family,confirmed),v=pair.alternate?actualFour(pair.alternate.teams,pair.alternate.steps,seat,family,confirmed):null;
  const identities=[b,...v?[v]:[]].map(x=>x.hidden.join('|'));assert(identities.every(x=>legalCombos.includes(x)),cell.id+' exhaustive legal identity support dropped actual synthetic world');
  const unique=new Set(identities),identityCoverage={legal:sup.possibilities,confirmed:sup.confirmed.length,pairedWorlds:identities.length,distinctPairedIdentities:unique.size,unrepresented:sup.possibilities-unique.size,tail:1-unique.size/sup.possibilities};
  const args={dex,model,calibration,publicLines:lines,seat,ownRegistration:ctx.own_registration,mode:'team'},bf=beliefCore.forecast(args);
  // Static evidence conditioning only. No old speed-order certificate used
  // in the candidate-runtime audit; points are unobserved stress support.
  if(bf.observed.bad){rows.push({id:cell.id,split:g.split,status:'identity-only-ambiguous-set-evidence',identityCoverage});continue;}
  const seen=sup.confirmed.map(species=>{
   const f=family(species),forms=bf.observed.facts[f]?.forms||[];return {species:forms.length===1?forms[0]:species,active:false,fainted:false};
  });
  const cat=rawCatalog(prior,registrations,bf.observed);
  const trainSupport=fromBelief({dex,prior,belief:bf,preview:sup.preview,seen,maximumWorlds:2});
  const allSupport=fromBelief({dex,prior,belief:cat,preview:sup.preview,seen,maximumWorlds:2});
  for(const s of [trainSupport,allSupport]){
   assert(s.support.verified&&s.support.total===sup.possibilities,'independent full identity enumeration mismatch');
   assert(s.support.identities.every(q=>legalCombos.includes(q.hiddenFamilies.sort().join('|'))));
  }
  rows.push({id:cell.id,split:g.split,turn:cell.turn,status:'audited-static-source-conditional-support',identityCoverage,
   train:{...normalizeSupport(trainSupport),members:Object.fromEntries(Object.entries(bf.member).map(([f,x])=>[f,{sourceSets:x.entries.length,unknownMember:x.unknown}]))},
   fullCatalog:{...normalizeSupport(allSupport),members:Object.fromEntries(Object.entries(cat.member).map(([f,x])=>[f,{sourceSets:x.entries.length,unknownMember:null}]))},
   evaluatorOnly:{base:{earlier:evaluateActual(prior,bf,b,family),all:evaluateActual(prior,cat,b,family)},
    alternate:v?{earlier:evaluateActual(prior,bf,v,family),all:evaluateActual(prior,cat,v,family)}:null}});
 }
 return {schema:'teacher-7aa-source-support-structural-audit-1',nativePin:owner.runtime.revision,cutoffTrain:train.length,cutoffCalibration:cal.length,fullRegistrations:registrations.length,rows};
}
if(require.main===module){
 const [s,a,p,sets,reg,native,adapter,belief,reserve]=process.argv.slice(2);
 const m=require(path.resolve(adapter)),owner=m.load(native,m.CANDIDATE),read=f=>JSON.parse(fs.readFileSync(f));
 const out=run({owner,source:read(s),audit:read(a),pairs:read(p),prior:read(sets),registrations:read(reg).teams,beliefCore:require(path.resolve(belief)),reserveSupport:require(path.resolve(reserve)).reserveSupport});
 process.stdout.write(JSON.stringify(out));
}
module.exports={run,rawCatalog,evaluateActual};
