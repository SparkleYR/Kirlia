'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib'),path=require('node:path');
const {load,CANDIDATE,OLD,FORMAT}=require('../native_migration/runtime.cjs');
const {setup,choose,move,m,full,support,second}=require('../native_migration/diagnostic.cjs');
const base=require('../../tools/recovery_projection.cjs'),legacy=require('../../tools/practice_native_position.cjs');
const E=require('./public-effects.cjs'),{menu}=require('../meta_ui_next/request-boundary/raw-menu.cjs');
const directory=process.env.KIRLIA_7AA||path.resolve(__dirname,'../../out/engine/md-next/upstream');
const owner=load(directory,CANDIDATE),extract=require(path.join(directory,'dist/sim/battle.js')).extractChannelMessages;
const lines=b=>extract(b.log.join('\n'),[0])[0].filter(l=>l&&l!=='|'&&!l.startsWith('|t:|'));
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const deterministic=b=>{b.randomizer=n=>n;b.randomChance=(n,d)=>n>=d/2;};
const proof=(b,teams,seat)=>E.evidence(owner,{publicLines:lines(b),ownRegistration:teams[seat],seat});
const relative=(b,seat)=>[b.sides[seat],b.sides[1-seat]];
// Exact synthetic test fixture known to EVALUATOR ONLY. Public evidence is
// always computed separately using focal registration + spectator prefix.
// Combining the two own ledgers here controls hidden spread/HP confounds in
// native-mechanics tests; this is never a policy or estimated-world input.
function exactScenario(b,teams,seat){
 const a=base.buildSample({b,i:seat,ownTeam:teams[seat],revision:2,lines:lines(b)}),c=base.buildSample({b,i:1-seat,ownTeam:teams[1-seat],revision:2,lines:lines(b)});
 if(a.unsupported||c.unsupported)throw Error(a.unsupported||c.unsupported);
 const s=a.sample.scenario,l=a.sample.ledger;
 s.opponent=c.sample.scenario.own;s.bench.opponent=c.sample.scenario.bench.own;s.allow_mega.opponent=c.sample.scenario.allow_mega.own;s.known_four.opponent=true;
 l.pokemon.opponent=c.sample.ledger.pokemon.own;
 return {scenario:s,ledger:l};
}
const guard=(b,seat)=>move(b,seat,1,'Protect');
function step(b,first,seat=0,other){
 const cmds=[];cmds[seat]=first;cmds[1-seat]=other;deterministic(b);choose(b,cmds);
}
const gen=m('Greninja','Torrent','Timid',['Protect','Ice Beam','Dark Pulse','Water Shuriken'],'Greninjite');
const lib=m('Cinderace','Libero','Jolly',['Protect','Pyro Ball','Low Kick','U-turn'],'',{hp:2,atk:32,spe:32});
const ghost=m('Gengar','Cursed Body','Timid',['Protect','Shadow Ball','Sludge Bomb'],'',{hp:32,spa:2,spe:32});
const fire=m('Scovillain','Insomnia','Calm',['Fire Spin','Protect','Leech Seed'],'',{hp:32,spd:32,spe:2});
const durable=m('Milotic','Marvel Scale','Calm',['Protect','Recover','Ice Beam'],'',{hp:32,spd:32,def:2});
const guardTeam=m('Vaporeon','Water Absorb','Bold',['Protect','Wish'],'',{hp:32,def:32,spd:2});
function typeControl(seat,kind){
 const g=kind==='protean'?gen:lib,teams=[full(g,guardTeam),full(ghost,second)];if(seat)teams.reverse();
 const b=setup(owner,teams,[17,29,76,4]),s=b.sides[seat],target=s.active[0],foe=b.sides[1-seat];
 try{
  step(b,move(b,seat,0,'Protect')+(kind==='protean'?' mega':'')+', '+guard(b,seat),seat,move(b,1-seat,0,'Protect')+', '+guard(b,1-seat));
  assert.deepEqual(target.getTypes(),['Normal']);assert.equal(target.abilityState[kind],true);
  const pr=proof(b,teams,seat),oppPr=proof(b,teams,1-seat);
  assert.deepEqual(pr.issues,[]);assert.equal(pr.type.length,1);assert.equal(pr.type[0].side,'own');assert.equal(oppPr.type[0].side,'opponent');assert.equal(pr.type[0].ability,kind);
  const {scenario,ledger}=exactScenario(b,teams,seat),raw=legacy.createPosition(owner,scenario,ledger),fixed=E.createPosition(owner,scenario,ledger,pr);
  const fixedOpp=exactScenario(b,teams,1-seat),reverse=E.createPosition(owner,fixedOpp.scenario,fixedOpp.ledger,oppPr);
  try{
   assert.deepEqual(fixed.p1.active[0].getTypes(),['Normal']);assert.equal(fixed.p1.active[0].abilityState[kind],true);assert.deepEqual(reverse.p2.active[0].getTypes(),['Normal']);
   assert.notDeepEqual(raw.p1.active[0].getTypes(),['Normal']);assert.equal(raw.p1.active[0].abilityState[kind],undefined);
   const special=kind==='protean'?'Ice Beam':'Low Kick';
   const prepare=state=>{const actual=state===b?seat:0,ours=state.sides[actual].active[0],start=ours.hp;const out=state.log.length;
    step(state,move(state,actual,0,special,2)+', '+guard(state,actual),actual,move(state,1-actual,0,'Shadow Ball',1)+', '+guard(state,1-actual));
    return {type:ours.getTypes().join('/'),hpLoss:start-ours.hp,flags:!!ours.abilityState[kind],retypes:state.log.slice(out).filter(x=>x.includes('|typechange|'))};};
   const a=prepare(b),h=prepare(fixed),old=prepare(raw);
   assert.equal(a.type,'Normal');assert.equal(h.type,'Normal');assert.equal(a.hpLoss,0);assert.equal(h.hpLoss,0);assert.equal(h.retypes.length,0);assert.notEqual(old.type,'Normal');assert.ok(old.hpLoss>0);assert.ok(old.retypes.length>0);
   // Public switch/reentry: old type+consumed flag must not survive either
   // in native state or in public evidence. On reentry next actual move can
   // activate again. Use Protect on the unaffected partners.
   step(b,'switch 3, '+guard(b,seat),seat,move(b,1-seat,0,'Protect')+', '+guard(b,1-seat));
   assert.equal(proof(b,teams,seat).type.length,0);assert.equal(target.abilityState[kind],true); // bench state not exposed/cannot use
   step(b,'switch 3, '+guard(b,seat),seat,move(b,1-seat,0,'Protect')+', '+guard(b,1-seat));
   assert.equal(b.sides[seat].active[0],target);assert.equal(target.abilityState[kind],undefined);assert.deepEqual(target.getTypes(),kind==='protean'?['Water','Dark']:['Fire']);assert.equal(proof(b,teams,seat).type.length,0);
   step(b,move(b,seat,0,'Protect')+', '+guard(b,seat),seat,move(b,1-seat,0,'Protect')+', '+guard(b,1-seat));
   assert.equal(target.abilityState[kind],true);assert.deepEqual(target.getTypes(),['Normal']);assert.equal(proof(b,teams,seat).type.length,1);
   return {seat,kind,actual:a,legacy:old,corrected:h,reentry:'native reset and second public activation'};
  }finally{raw.destroy();fixed.destroy();reverse.destroy();}
 }finally{b.destroy();}
}
const boundState=m=>m.volatiles.partiallytrapped;
function bindingControl(seat,band=false,ghostTarget=false,shed=false){
 const victim=ghostTarget?ghost:{...durable,item:shed?'Shed Shell':''},source={...fire,item:band?'Binding Band':''};
 const teams=[full(victim,guardTeam),full(source,second)];if(seat)teams.reverse();
 const b=setup(owner,teams,[17,29,76+(band?1:0),4]),victimMon=b.sides[seat].active[0],sourceMon=b.sides[1-seat].active[0];
 try{
  // Recover at full HP (or a harmless non-protecting self move for Gengar).
  // Gengar attacks the OTHER active target, leaving Fire Spin user healthy.
  const action=ghostTarget?move(b,seat,0,'Shadow Ball',2):move(b,seat,0,'Recover');
  step(b,action+', '+guard(b,seat),seat,move(b,1-seat,0,'Fire Spin',1)+', '+guard(b,1-seat));
  const a=boundState(victimMon),p=proof(b,teams,seat),reverse=proof(b,teams,1-seat);assert.ok(a);assert.deepEqual(p.issues,[]);assert.equal(p.binding.length,1);assert.equal(reverse.binding[0].side,'opponent');
  assert.deepEqual(p.binding[0].remaining,[4,5]);assert.equal(p.binding[0].divisors.length,1);assert.deepEqual(p.binding[0].divisors,[band?6:8]);assert.ok(p.binding[0].remaining.includes(a.duration));
  const {scenario,ledger}=exactScenario(b,teams,seat),raw=legacy.createPosition(owner,scenario,ledger),opts=E.variants(p);
  assert.equal(opts.length,2);assert.throws(()=>E.createPosition(owner,scenario,ledger,p),/duration\/divisor uncertain/);
  assert.throws(()=>E.createPosition(owner,scenario,ledger,p,{[p.binding[0].slot]:{duration:3,divisor:a.boundDivisor}}),/outside public support/);
  const actualTrapped=!!victimMon.trapped,actualOffer=menu(b.sides[seat].activeRequest).some(x=>x.startsWith('switch 3,'));
  assert.equal(actualTrapped,!ghostTarget&&!shed);assert.equal(actualOffer,ghostTarget||shed);
  assert.ok(!boundState(raw.p1.active[0]));assert.ok(menu(raw.p1.activeRequest).some(x=>x.startsWith('switch 3,')));
  const worlds=opts.map(v=>E.createPosition(owner,scenario,ledger,p,v));
  const result={seat,band,ghostTarget,shed,actualDuration:a.duration,support:p.binding[0].remaining,divisors:p.binding[0].divisors,actualTrapped,actualOffer,legacyOffer:true,worlds:[]};
  // Oracle is an evaluator-only clone of the actual synthetic native battle.
  // It verifies the very next residual; its hidden duration is never supplied
  // to the projection or used to choose one of the public support branches.
  const oracle=owner.clone(b);
  try{
   const x=oracle.sides[seat].active[0],hp=x.hp,y=raw.p1.active[0],oldHp=y.hp;
   step(oracle,move(oracle,seat,0,'Protect')+', '+guard(oracle,seat),seat,move(oracle,1-seat,0,'Protect')+', '+guard(oracle,1-seat));
   step(raw,move(raw,0,0,'Protect')+', '+guard(raw,0),0,move(raw,1,0,'Protect')+', '+guard(raw,1));
   result.actualResidual=hp-x.hp;result.legacyResidual=oldHp-y.hp;
   assert.equal(result.actualResidual,Math.floor(x.baseMaxhp/a.boundDivisor));assert.equal(result.legacyResidual,0);
  }finally{oracle.destroy();}
  try{
   for(let j=0;j<worlds.length;j++){
    const w=worlds[j],m=w.p1.active[0],status=boundState(m);assert.equal(status.source,w.p2.active[0]);assert.equal(status.boundDivisor,a.boundDivisor);assert.equal(!!m.trapped,actualTrapped);assert.equal(menu(w.p1.activeRequest).some(x=>x.startsWith('switch 3,')),actualOffer);
    // Actual native damage from the restored ongoing condition, with no
    // new Fire Spin and no invented RNG-dependent effect application.
    const before=m.hp,logAt=w.log.length,initialDuration=status.duration;
    step(w,move(w,0,0,'Protect')+', '+guard(w,0),0,move(w,1,0,'Protect')+', '+guard(w,1));
    assert.equal(before-m.hp,result.actualResidual);assert.equal(boundState(m).duration,initialDuration-1);assert.ok(w.log.slice(logAt).some(l=>l.includes('[partiallytrapped]')&&l.startsWith('|-damage|')));
    result.worlds.push({duration:opts[j][p.binding[0].slot].duration,damage:before-m.hp,remaining:boundState(m).duration,offer:actualOffer});
   }
   if(ghostTarget||shed){
    step(b,'switch 3, '+guard(b,seat),seat,move(b,1-seat,0,'Protect')+', '+guard(b,1-seat));
    assert.equal(proof(b,teams,seat).binding.length,0);assert.equal(boundState(victimMon),undefined);
    step(b,'switch 3, '+guard(b,seat),seat,move(b,1-seat,0,'Protect')+', '+guard(b,1-seat));
    assert.equal(b.sides[seat].active[0],victimMon);assert.equal(proof(b,teams,seat).binding.length,0);assert.equal(boundState(victimMon),undefined);
    result.release='recipient switched/reentered; no stale effect';
   }else{
    // Source leaves: public native end (partiallytrapped, silent) clears.
    const prev=victimMon.hp;
    step(b,move(b,seat,0,'Protect')+', '+guard(b,seat),seat,'switch 3, '+guard(b,1-seat));
    assert.equal(victimMon.hp,prev);assert.equal(boundState(victimMon),undefined);assert.equal(proof(b,teams,seat).binding.length,0);assert.ok(menu(b.sides[seat].activeRequest).some(x=>x.startsWith('switch 3,')));
    step(b,move(b,seat,0,'Recover')+', '+guard(b,seat),seat,'switch 3, '+guard(b,1-seat));
    assert.equal(b.sides[1-seat].active[0],sourceMon);assert.equal(proof(b,teams,seat).binding.length,0);assert.equal(boundState(victimMon),undefined);
    result.release='source switched/reentered; public expiry cleared';
   }
   return result;
  }finally{raw.destroy();worlds.forEach(w=>w.destroy());}
 }finally{b.destroy();}
}
function expiryControl(seat,seed){
 const teams=[full(durable,guardTeam),full(fire,second)];if(seat)teams.reverse();const b=setup(owner,teams,seed),v=b.sides[seat].active[0],history=[];
 try{
  step(b,move(b,seat,0,'Recover')+', '+guard(b,seat),seat,move(b,1-seat,0,'Fire Spin',1)+', '+guard(b,1-seat));
  const first=boundState(v).duration;
  while(boundState(v)){
   const p=proof(b,teams,seat);assert.deepEqual(p.issues,[]);const support=p.binding[0].remaining,duration=boundState(v).duration;assert.ok(support.includes(duration));history.push({turn:b.turn,duration,support});
   step(b,move(b,seat,0,'Recover')+', '+guard(b,seat),seat,move(b,1-seat,0,'Protect')+', '+guard(b,1-seat));
  }
  assert.equal(proof(b,teams,seat).binding.length,0);assert.ok(menu(b.sides[seat].activeRequest).some(x=>x.startsWith('switch 3,')));
  return {seat,seed,first,history,endTurn:b.turn};
 }finally{b.destroy();}
}
function archives(){
 const input=path.resolve(__dirname,'../meta_detached_history/evidence/rust-t2-actual-views.jsonl.gz'),rows=zlib.gunzipSync(fs.readFileSync(input)).toString().trim().split('\n').map(JSON.parse),out=[];
 const teams=require('../meta_regret_early/team-exports.json'),lookup=new Map(teams.groups.filter(g=>g.split==='feasibility').flatMap(g=>g.teams.flatMap(t=>t.variants.map(v=>[v.sha256,v]))));
 for(const k of [97,98,113,114]){
  const r=rows[k],teams=r.meta.pair.map(h=>owner.sim.Teams.import(lookup.get(h).paste)),b=new owner.sim.Battle({formatid:FORMAT,p1:{name:'p1',team:teams[0]},p2:{name:'p2',team:teams[1]},seed:r.meta.seed,send(){}});
  try{
   for(const phase of r.meta.attempts)for(const a of phase)assert.equal(b.choose(b.sides[a.seat].id,a.cmd),a.kind==='accepted');
   // Test both seats' evidence, including actual hidden-opponent side; only
   // evaluator accesses actual type/counter and checks support inclusion.
   for(const seat of [0,1]){
    const frame=rows[r.meta.case*2+seat].frame,p=E.evidence(owner,{publicLines:frame.publicPrefix,seat,ownRegistration:frame.ownRegistration});assert.deepEqual(p.issues,[]);
    const d=require('../meta_detached_history/project-history.cjs').project(owner,frame,2),direct=base.buildSample({b,i:seat,ownTeam:frame.ownRegistration,revision:2,lines:lines(b)}),details=[];
    // Canonical public evidence corrects *both* old direct and detached
    // projection rows, not merely their serialized names. No future action.
    assert.deepEqual(E.prepare(d.sample.scenario,d.sample.ledger,p),E.prepare(direct.sample.scenario,direct.sample.ledger,p));
    const built=E.variants(p).map(v=>E.createPosition(owner,d.sample.scenario,d.sample.ledger,p,v));
    try{for(const e of p.type){const a=b.sides[e.side==='own'?seat:1-seat].active.find(m=>m.species.id===e.species);assert.equal(a.getTypes().join('/'),e.type);assert.equal(a.abilityState[e.ability],true);for(const q of built){const x=q.sides[e.side==='own'?0:1].active.find(m=>m.species.id===e.species);assert.equal(x.getTypes().join('/'),e.type);assert.equal(x.abilityState[e.ability],true);}details.push({type:e.type,side:e.side,ability:e.ability});}
     for(const e of p.binding){const a=b.sides[e.side==='own'?seat:1-seat].active.find(m=>m.species.id===e.species),state=boundState(a);assert.ok(e.remaining.includes(state.duration));assert.ok(e.divisors.includes(state.boundDivisor));for(const q of built){const x=q.sides[e.side==='own'?0:1].active.find(m=>m.species.id===e.species);assert.equal(!!x.trapped,!!a.trapped);assert.ok(boundState(x));}details.push({binding:e.move,side:e.side,actualDuration:state.duration,remaining:e.remaining,divisors:e.divisors,actualTrapped:!!a.trapped});}
    }finally{built.forEach(q=>q.destroy());}
    out.push({row:k,seat,canonicalDirectDetached:true,details});
   }
  }finally{b.destroy();}
 }
 return out;
}
function unknownControl(seat){
 const victim=m('Clefable','Magic Guard','Calm',['Protect','Calm Mind','Moonblast'],'',{hp:32,spd:32,def:2}),initial=[full(victim,guardTeam),full(fire,second)],results=[];
 if(seat)initial.reverse();
 for(const band of [false,true]){
  const teams=structuredClone(initial);teams[1-seat][0].item=band?'Binding Band':'';
  const b=setup(owner,teams,[17,29,76,4]);
  try{
   step(b,move(b,seat,0,'Calm Mind')+', '+guard(b,seat),seat,move(b,1-seat,0,'Fire Spin',1)+', '+guard(b,1-seat));
   const v=b.sides[seat].active[0],s=boundState(v),pub=lines(b),p=proof(b,teams,seat);
   assert.ok(s);assert.deepEqual(p.issues,[]);assert.equal(p.binding[0].residuals,0);assert.deepEqual(p.binding[0].divisors,[6,8]);assert.deepEqual(p.binding[0].remaining,[4,5]);assert.equal(E.variants(p).length,4);assert.ok(p.binding[0].divisors.includes(s.boundDivisor));
   const reverse=proof(b,teams,1-seat);assert.deepEqual(reverse.issues,[]);assert.deepEqual(reverse.binding[0].divisors,band?[6,8]:[8]);
   const {scenario,ledger}=exactScenario(b,teams,seat),worlds=E.variants(p).map(a=>E.createPosition(owner,scenario,ledger,p,a));
   try{for(const w of worlds){const x=w.p1.active[0],before=x.hp;step(w,move(w,0,0,'Protect')+', '+guard(w,0),0,move(w,1,0,'Protect')+', '+guard(w,1));assert.equal(x.hp,before);assert.ok(boundState(x));}}finally{worlds.forEach(w=>w.destroy());}
   results.push({pub,p,actual:s.boundDivisor,band});
  }finally{b.destroy();}
 }
 assert.deepEqual(results[0].pub,results[1].pub,'different hidden source item leaked through public lines');assert.deepEqual(results[0].p,results[1].p,'public evidence output changed with hidden item');
 return {seat,identicalPublicPrefixes:true,actualDivisors:results.map(x=>x.actual),support:results[0].p.binding[0].divisors,worlds:4};
}
function combinedControl(seat){
 const g={...gen,moves:['Shadow Sneak','Protect','Ice Beam','Dark Pulse']},teams=[full(g,guardTeam),full(fire,second)];if(seat)teams.reverse();
 const b=setup(owner,teams,[17,29,76,4]);
 try{
  step(b,move(b,seat,0,'Shadow Sneak',2)+' mega, '+guard(b,seat),seat,move(b,1-seat,0,'Fire Spin',1)+', '+guard(b,1-seat));
  const v=b.sides[seat].active[0],p=proof(b,teams,seat);assert.deepEqual(p.issues,[]);assert.equal(p.type[0].type,'Ghost');assert.equal(p.binding.length,1);assert.ok(boundState(v));assert.ok(!v.trapped);assert.ok(menu(b.sides[seat].activeRequest).some(x=>x.startsWith('switch 3,')));
  const {scenario,ledger}=exactScenario(b,teams,seat),worlds=E.variants(p).map(a=>E.createPosition(owner,scenario,ledger,p,a));
  try{for(const w of worlds){const x=w.p1.active[0];assert.deepEqual(x.getTypes(),['Ghost']);assert.ok(x.abilityState.protean);assert.ok(boundState(x));assert.ok(!x.trapped);assert.ok(menu(w.p1.activeRequest).some(q=>q.startsWith('switch 3,')));step(w,'switch 3, '+guard(w,0),0,move(w,1,0,'Protect')+', '+guard(w,1));assert.equal(boundState(x),undefined);}}
  finally{worlds.forEach(w=>w.destroy());}
  return {seat,type:'Ghost',binding:true,actualSwitchOffered:true,worlds:worlds.length,correctedSwitchOffered:true};
 }finally{b.destroy();}
}
function negativeControls(){
 const input=path.resolve(__dirname,'../meta_detached_history/evidence/rust-t2-actual-views.jsonl.gz'),rows=zlib.gunzipSync(fs.readFileSync(input)).toString().trim().split('\n').map(JSON.parse),type=rows[97].frame,bind=rows[98].frame;
 const p=(r,lines)=>E.evidence(owner,{publicLines:lines,seat:r.seat,ownRegistration:r.ownRegistration});
 const t=p(type,type.publicPrefix),b=p(bind,bind.publicPrefix),cases=[];
 const blocked=(label,r,l)=>{const x=p(r,l);assert.ok(x.issues.length,label);assert.throws(()=>E.variants(x),/unsupported/);cases.push({label,issues:x.issues});};
 blocked('nonexplicit Reflect Type',type,type.publicPrefix.map(l=>l.includes('|typechange|')?l.replace('Normal|[from] ability: Protean','[from] move: Reflect Type'):l));
 blocked('ability lifecycle after consumed type',type,[...type.publicPrefix.slice(0,-1),'|-ability|p2a: Greninja|Torrent|Protean|[from] move: Skill Swap',type.publicPrefix.at(-1)]);
 blocked('missing binding source action',bind,bind.publicPrefix.filter(l=>!l.startsWith('|move|p2b: Scovillain|Fire Spin|')));
 blocked('missing binding activation',bind,bind.publicPrefix.filter(l=>!l.includes('|-activate|p1a: Excadrill|move: Fire Spin|')));
 blocked('contradictory binding residual',bind,bind.publicPrefix.map(l=>l.includes('[partiallytrapped]')&&l.startsWith('|-damage|')?l.replace('42/100','54/100'):l));
 blocked('midturn prefix',bind,bind.publicPrefix.slice(0,-1));
 blocked('missing upkeep',bind,bind.publicPrefix.filter(l=>l!=='|upkeep'));
 blocked('duplicate upkeep',bind,bind.publicPrefix.flatMap(l=>l==='|upkeep'?[l,l]:[l]));
 assert.throws(()=>E.variants(JSON.parse(JSON.stringify(t))),/unverified public proof/);assert.throws(()=>E.variants(JSON.parse(JSON.stringify(b))),/unverified public proof/);
 assert.throws(()=>E.evidence(owner,{publicLines:type.publicPrefix,seat:type.seat,ownRegistration:type.ownRegistration,hidden:true}),/unexpected nonpublic evidence field/);
 const old=load(process.env.KIRLIA_362D||path.resolve(__dirname,'../../../kirlia-postgame-3/out/engine/md/upstream'),OLD);
 assert.throws(()=>E.evidence(old,{publicLines:type.publicPrefix,seat:type.seat,ownRegistration:type.ownRegistration}),/exact corrected native pin/);
 const oldMislabel=Object.create(old);oldMislabel.runtime={...old.runtime,revision:CANDIDATE};assert.throws(()=>E.evidence(oldMislabel,{publicLines:type.publicPrefix,seat:type.seat,ownRegistration:type.ownRegistration}),/native module pin mismatch/);
 return {cases,forgedProofRejected:true,extraInputsRejected:true,oldPinRejected:true,mislabelledOldModuleRejected:true};
}
if(require.main===module){const op=process.argv[2];let result;
 if(op==='type')result=[0,1].flatMap(s=>['protean','libero'].map(k=>typeControl(s,k)));
 else if(op==='binding')result=[0,1].flatMap(s=>[[false,false,false],[true,false,false],[false,true,false],[false,false,true]].map(a=>bindingControl(s,...a)));
 else if(op==='expiry')result=[0,1].flatMap(s=>[[17,29,76,4],[17,29,77,4]].map(seed=>expiryControl(s,seed)));
 else if(op==='archive')result=archives();else if(op==='unknown')result=[0,1].map(unknownControl);else if(op==='negative')result=negativeControls();else if(op==='combined')result=[0,1].map(combinedControl);else throw Error('type|binding|expiry|archive|unknown|negative');console.log(JSON.stringify(result,null,2));}
module.exports={owner,lines,proof,exactScenario,typeControl,bindingControl,expiryControl,archives,unknownControl,combinedControl,negativeControls};
