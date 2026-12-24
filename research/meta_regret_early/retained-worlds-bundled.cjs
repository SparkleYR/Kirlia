'use strict';
// PORTABLE LOCAL-DEPENDENCY RE-DERIVATION: archived original harness remains exact.

// Structural T1 source worlds only; no future play, terminal score, policy
// labels, opponent true set or actual RNG passed to source sampler.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{performance}=require('node:perf_hooks'),assert=require('node:assert/strict');
const {load,CANDIDATE,FORMAT}=require('../native_migration/runtime.cjs'),{menu,ownRequest}=require('../meta_independent_next/raw-menu.cjs');
const A=require('../../tools/offline_arena.cjs'),{normalize,reduce}=require('../../tools/recovery_projection.cjs'),S=require('../meta_ui_next/scripted.cjs');
const {boardState}=require('../meta_ui_next/annotations.cjs');
const P=require('../meta_only/observed-sets.json'),reg=require('./panel.json'),exports_=require('./team-exports.json');
const sha=x=>createHash('sha256').update(x).digest('hex'),sig=x=>sha(JSON.stringify(x)),id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const W=path.resolve(__dirname,'../..');
function dep(rel,hash){const p=path.join(W,rel);if(sha(fs.readFileSync(p))!==hash)throw Error('Frozen source changed '+rel);return require(p);}
const B=dep('research/meta_belief/belief.cjs','c29ceaac77af8d86231227ea9fae76f3925fed66a9ab9dea1eb38b8a08787748');
const F=dep('research/policy_regret/source_support.cjs','998f7377f66282e0d7415d729f9aaa9b2f01ccdb0340820f7ea13875ebbd5649');
const BR=dep('research/policy_regret/bring.cjs','c1692f33ff8fc7d618f9ea7445bcdc1e06de2e1c0abd6a0955d9d9d1043fb638');
const planned=exports_.groups.filter(g=>g.split==='feasibility').flatMap(g=>[0,1].flatMap(variant=>exports_.seedPlan.prefix.flatMap(seed=>[0,1].map(seat=>({id:g.id,variant,seed,seat})))));
const seedVector=seed=>[30971,seed,581,Math.imul(seed,2039)&65535];
function native(){const dir=process.env.KIRLIA_7AA,owner=load(dir,CANDIDATE),extract=require(path.join(dir,'dist/sim/battle.js')).extractChannelMessages;return {owner,lines:b=>extract(b.log.join('\n'),[0])[0].filter(l=>l&&l!=='|'&&!l.startsWith('|t:|'))};}
function battle(owner,teams,seed){return new owner.sim.Battle({formatid:FORMAT,p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])},seed,send(){}});}
function declass(owner,lines,b,own,seat,ownOrder){
 // No true opponent original team, submitted choices, item, stats, hidden
 // bring order or actual RNG enters this frame. The own order is known.
 return {seat,ownRegistration:structuredClone(own),ownRequest:ownRequest(b.sides[seat].activeRequest,seat),ownOrder,publicLines:lines(b)};
}
function supportModel(dex){
 const train=reg.sourcePrior.rows.filter(r=>P.events[r.event].date<='2026-12-07'),cal=reg.sourcePrior.rows.filter(r=>P.events[r.event].date>'2026-12-07');
 const model=B.compile(dex,P,train),calibration=B.calibrate(model,cal,dex,P);
 return {model,calibration,train:train.length,cal:cal.length};
}
function phenotype(dex,publicLines,side,team){
 const rows=publicLines.filter(l=>l.startsWith('|poke|'+side+'|')).map(l=>l.split('|')[3].split(', '));
 if(rows.length!==team.length)throw Error('public preview phenotype not aligned');
 return team.map((m,j)=>{
  const [species,...details]=rows[j];
  if(id(dex.species.get(species).baseSpecies)!==id(dex.species.get(m.species).baseSpecies))throw Error('public preview phenotype family mismatch');
  const gender=details.find(x=>x==='M'||x==='F');
  if(!gender&&m.gender&&m.gender!=='N')throw Error('gender contradicts public preview');
  return {...m,...(gender?{gender}:{}),...(details.includes('shiny')?{shiny:true}:{})};
 });
}
function sourceWorlds({owner,lines},frame,support,deadline,retain,check=()=>{}){
 const started=performance.now(),dex=owner.sim.Dex.mod('champions'),{seat,ownRegistration,ownRequest:ownReq,ownOrder,publicLines}=frame;
 if(publicLines.some(s=>typeof s!=='string'||/^\|(split|request|sideupdate|choice|updatepoke)\|/.test(s)))throw Error('nonpublic frame');
 if(!/^team [1-6]{4}$/.test(ownOrder)||publicLines.some(s=>/^\|move\|/.test(s)))throw Error('T1 initial public-prefix support required');
 const n=normalize(publicLines),view=reduce(dex,n.lines,seat,ownRegistration),pub=A.board(publicLines),foeID='p'+(2-seat);
 const preview=pub.six[foeID],seen=Object.values(view.records[foeID]).map(x=>({species:x.species,active:!!x.active,fainted:!!x.fainted}));
 const family=s=>id(dex.species.get(s).baseSpecies);
 const expected=BR.enumerate({preview,seen,familyOf:family,issues:[...n.issues,...view.issues]});
 const result={expected:expected.total??null,sourceIdentities:0,sourceAssignments:0,nativeIdentities:0,nativeWorlds:0,attemptedWorlds:0,unsupported:[],witnesses:[],ownMenu:menu(ownReq).length,unknown:null,phaseMs:{}};
 if(!expected.verified){result.unsupported.push(expected.reason);return result;}
 const belief=B.forecast({dex,model:support.model,calibration:support.calibration,publicLines,seat,ownRegistration,mode:'order'});
 const src=F.fromBelief({dex,prior:P,belief,preview,seen,issues:belief.observed.bad?['ambiguous observed prefix']:[],maximumWorlds:2,deadline});
 result.sourceIdentities=src.coverage.represented;result.sourceAssignments=src.fullSourceAssignments||0;result.unknown={members:Object.fromEntries(Object.entries(belief.member).map(([f,k])=>[f,k.unknown])),whole:belief.whole.unknown};
 result.phaseMs.source=performance.now()-started;
 if(!result.sourceIdentities){result.unsupported.push(...new Set(src.representation.map(x=>x.reason||'unrepresented')));return result;}
 const activeSlots=['a','b'].map(s=>n.raw[foeID+s]).map(r=>r?.species).filter(Boolean);
 if(activeSlots.length!==2||new Set(activeSlots.map(family)).size!==2){result.unsupported.push('ambiguous initial opposing lead slots');return result;}
 const expectedLines=JSON.stringify(publicLines),ownSignature=JSON.stringify(ownReq),identities=new Set();
 for(let round=0;round<2;round++)for(const rep of src.representation)if(rep.worlds[round]){
  const w=rep.worlds[round];
  if(performance.now()>=deadline){result.unsupported.push('structural deadline');return {...result,nativeIdentities:identities.size};}
  check();result.attemptedWorlds++;
  // Source sheet can report Mega ability even though the registered native
  // base has another ability. Native validator normalizes it; the conditional
  // witness explicitly records this unresolved assumption.
  const raw=w.registration.map(m=>({species:m.registeredSpecies,item:m.registeredItem,ability:m.registeredAbility,nature:m.nature,moves:m.moves,evs:m.sp,level:50}));
  const sourceWithPublicPhenotype=phenotype(dex,publicLines,foeID,raw),validated=owner.team(sourceWithPublicPhenotype);
  if(!validated.valid){result.unsupported.push('native source registration rejected');continue;}
  const hypothetical=validated.team;
  const fams=hypothetical.map(m=>family(m.species)),order=activeSlots.map(s=>fams.indexOf(family(s))+1);
  const back=rep.knownFour.filter(f=>!activeSlots.map(family).includes(f)).map(f=>fams.indexOf(f)+1);
  if(order.some(x=>x<=0)||back.length!==2||back.some(x=>x<=0)){result.unsupported.push('identity missing from source world');continue;}
  const ownWithPublicPhenotype=phenotype(dex,publicLines,'p'+(1+seat),ownRegistration),chosenFour='team '+order.concat(back).join(''),teams=seat?[hypothetical,ownWithPublicPhenotype]:[ownWithPublicPhenotype,hypothetical],orders=seat?[chosenFour,ownOrder]:[ownOrder,chosenFour];
  // Public setup matches exact historical prefix. A fixed DIFFERENT setup RNG
  // is used for all sampled worlds; no actual seed is provided to source query.
  const b=battle(owner,teams,[831,107,929,311]);let kept=false;try{
   if(!orders.every((c,i)=>menu(ownRequest(b.sides[i].activeRequest,i)).includes(c))||!b.choose('p1',orders[0])||!b.choose('p2',orders[1])){result.unsupported.push('native source bring rejected');continue;}
   if(JSON.stringify(lines(b))!==expectedLines){
    const obs=lines(b);let k=publicLines.findIndex((l,i)=>l!==obs[i]);if(k<0)k=Math.min(publicLines.length,obs.length);
    if(!result.firstDiff)result.firstDiff={k,expected:publicLines[k]||null,actual:obs[k]||null};
    result.unsupported.push('source native public prefix divergence');continue;
   }
   const q=ownRequest(b.sides[seat].activeRequest,seat);if(JSON.stringify(q)!==ownSignature){result.unsupported.push('source native own request divergence');continue;}
   if(b.requestState!=='move'){result.unsupported.push('source native nonmove phase');continue;}
   identities.add(rep.key);result.nativeWorlds++;
   result.witnesses.push({key:rep.key,sourceKeys:w.sourceKeys,order:chosenFour,conditionalSetRank:w.priorWeight,registeredAbilityNormalization:w.registration.flatMap((m,j)=>id(m.registeredAbility)===id(hypothetical[j].ability)?[]:[{species:m.registeredSpecies,source:m.registeredAbility,nativeAssumed:hypothetical[j].ability}]),registration:sourceWithPublicPhenotype,publicHash:sig(lines(b)),ownHash:sig(q),setupSeed:[831,107,929,311]});
   if(retain){retain({key:rep.key,round,root:b,teams,witness:result.witnesses.at(-1)});kept=true;}
  }finally{if(!kept)b.destroy();}
 }
 result.nativeIdentities=identities.size;result.phaseMs.native=performance.now()-started-result.phaseMs.source;result.unsupported=[...new Set(result.unsupported)];return result;
}
function prepare({owner,lines},c,support){
 const g=exports_.groups.find(g=>g.id===c.id);assert.equal(g.split,'feasibility');const teams=g.teams.map(t=>t.variants[c.variant].team),b=battle(owner,teams,seedVector(c.seed));
 try{
  const intro=lines(b),orders=b.sides.map((s,i)=>S.preview(b,i,boardState(owner,intro,teams[i],i).pub));
  for(let i=0;i<2;i++){assert.ok(menu(ownRequest(b.sides[i].activeRequest,i)).includes(orders[i]));assert.ok(b.choose(b.sides[i].id,orders[i]));}
  if(b.requestState!=='move'||b.turn!==1)throw Error('initial scope unavailable');
  const began=performance.now(),frame=declass(owner,lines,b,teams[c.seat],c.seat,orders[c.seat]),before=JSON.stringify(b.toJSON()),r=sourceWorlds({owner,lines},frame,support,began+3000);
  assert.equal(JSON.stringify(b.toJSON()),before,'source support mutates actual game');
  // Only identity coverage scoring, separate from sampler. Never pass this
  // actual hidden brought set into sourceWorlds.
  const actual=b.sides[1-c.seat].pokemon.map(m=>id(b.dex.species.get(m.species.id).baseSpecies)).sort().join('|');
  return {c,ok:true,actualIdentityRepresented:r.witnesses.some(w=>w.key===actual),elapsedMs:performance.now()-began,frameHash:sig(frame),result:r};
 }finally{b.destroy();}
}
function main(){
 const [op,dir]=process.argv.slice(2);if(op!=='run'||!dir)throw Error('run NEW_DIRECTORY');
 const n=native(),support=supportModel(n.owner.sim.Dex.mod('champions'));
 fs.mkdirSync(dir,{recursive:false});fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({schema:'early-regret-t1-support-v2-public-phenotype',native:CANDIDATE,clockMs:3000,planned,train:support.train,cal:support.cal,unknown:support.calibration,panelHash:sha(fs.readFileSync(path.join(__dirname,'panel.json'))),teamHash:sha(fs.readFileSync(path.join(__dirname,'team-exports.json'))),codeHash:sha(fs.readFileSync(__filename)),scope:'structural setup source support only; no policy query, root scoring, or actual future outcome'}));
 for(const [j,c] of planned.entries()){
  const p=path.join(dir,String(j).padStart(3,'0')+'.json');fs.closeSync(fs.openSync(p+'.started','wx'));
  let r;try{r=prepare(n,c,support);}catch(e){r={c,ok:false,error:e.stack};}fs.writeFileSync(p,JSON.stringify(r)+'\n',{flag:'wx'});
  console.log(j,r.ok?[r.result.expected,r.result.sourceIdentities,r.result.nativeIdentities,r.result.nativeWorlds,r.result.unsupported].join(' '):r.error.slice(0,200));
 }
}
if(require.main===module)main();module.exports={planned,prepare,sourceWorlds,supportModel,native,seedVector,battle,declass,phenotype};
