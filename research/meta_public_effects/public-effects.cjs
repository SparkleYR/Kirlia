'use strict';
// Research-only corrected 7aa offline snapshot extension. The public evidence
// API has no native Battle/Side argument. Private durations cannot be inputs.
const path=require('node:path'),{execFileSync}=require('node:child_process');
const {CANDIDATE,FORMAT}=require('../native_migration/runtime.cjs');
const base=require('../../tools/recovery_projection.cjs');
const Fire=require('../md_rule_audit/flashfire_adapter.cjs');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,''),slot=x=>/^(p[12][ab]):/.exec(String(x??''))?.[1];
const typeAbilities=new Set(['protean','libero']),proofs=new WeakSet(),verifiedModules=new WeakSet();
const relative=(p,seat)=>p.slice(0,2)==='p'+(seat+1)?'own':'opponent';
const deepFreeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.values(x).forEach(deepFreeze);Object.freeze(x);}return x;};
function fail(x){throw Error('Public effects unsupported: '+x);}
function pin(owner){
 if(owner?.runtime?.revision!==CANDIDATE||owner?.formatId!==FORMAT||!owner?.sim?.Battle)fail('exact corrected native pin required');
 if(!verifiedModules.has(owner.sim)){
  const m=Object.values(require.cache).find(x=>x.exports===owner.sim&&/[\\/]dist[\\/]sim[\\/]index\.js$/.test(x.filename));
  if(!m)fail('unverified native module');const root=path.resolve(path.dirname(m.filename),'../..');
  const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true}).trim();
  if(git(['rev-parse','HEAD'])!==CANDIDATE)fail('native module pin mismatch');
  git(['diff','--quiet','HEAD','--','sim','data','lib','config/formats.ts']);verifiedModules.add(owner.sim);
 }
}
// The 7aa Champions public display is floor %, with 1% for positive HP
// below 1% and special color suffix at 20/50. Do not use SV ceil %.
function possibleHp(text,max){
 if(text==='0 fnt')return [0];
 const m=/^(\d+)\/100([gry])?(?: [a-z]+)?$/.exec(text||'');if(!m)return null;
 const pct=Number(m[1]),color=m[2],out=[];
 for(let h=1;h<=max;h++){
  const n=Math.floor(100*h/max)||1;if(n!==pct)continue;
  if(color&&(n===20?(h*5>max?'y':'r'):n===50?(h*2>max?'g':'y'):'')!==color)continue;
  out.push(h);
 }
 return out;
}
function residualDivisors(dex,actor,before,after,old){
 // Level-50 M-D native HP = base HP + 75 + legal 0..32 HP stat points,
 // except Shedinja. Enumerate all possible HP rather than guessing a build.
 if(actor.level!==50||actor.unknownType)return old;
 const sp=dex.species.get(actor.species);if(!sp.exists)return old;
 const max=sp.baseStats.hp===1?[1]:Array.from({length:33},(_,j)=>sp.baseStats.hp+75+j);
 if(possibleHp(before,max[0])===null||possibleHp(after,max[0])===null)return old;
 return old.filter(d=>max.some(m=>{
  const end=new Set(possibleHp(after,m)),amount=Math.max(1,Math.floor(m/d));
  return possibleHp(before,m).some(h=>end.has(Math.max(0,h-amount)));
 }));
}
function evidence(owner,input){
 pin(owner);if(!input||Object.keys(input).some(k=>!['publicLines','seat','ownRegistration'].includes(k)))fail('unexpected nonpublic evidence field');
 const {publicLines,seat,ownRegistration}=input;
 if(![0,1].includes(seat)||!Array.isArray(ownRegistration)||ownRegistration.length!==6||!Array.isArray(publicLines)||publicLines.some(l=>typeof l!=='string'||/^\|(split|request|sideupdate|updatepoke|choice)\|/.test(l)))fail('public prefix and own registration required');
 const open=publicLines.indexOf('|start');if(open<0||publicLines.filter(l=>l==='|start').length!==1)fail('one complete start required');
 const dex=owner.sim.Dex.mod('champions'),norm=base.normalize(publicLines),actors={},issues=[...norm.issues];
 const ownID='p'+(seat+1),roster=new Map(ownRegistration.map(m=>[id(dex.species.get(m.species).baseSpecies),m]));
 if(roster.size!==6)fail('ambiguous registration');
 // Grip Claw is Past in this exact M-D native; Binding Band is legal.
 if(!dex.items.get('gripclaw').isNonstandard||dex.items.get('bindingband').isNonstandard)fail('binding item rules changed');
 let turn=0,last=null,entry=0,atStart=false,upkeeps=0;const seenOwn=new Set();
 const depart=a=>{if(a){a.active=false;a.type=null;a.unknownType=null;a.binding=null;a.unknownBinding=null;}};
 const current=(p,what,hp)=>{
  const sp=dex.species.get(what?.split(',')[0]),level=Number(/(?:^|, )L(\d+)(?:,|$)/.exec(what||'')?.[1]||100);
  if(!sp.exists)issues.push('unverified active form');
  const own=p.startsWith(ownID),reg=own?roster.get(id(sp.baseSpecies)):null;
  // Own immutable registration proves initial held item on the first entry.
  // Later entry may have changed/consumed it: don't reset it to registration.
  // Opponent item remains unknown unless publicly revealed.
  const family=id(sp.baseSpecies),firstOwn=reg&&!seenOwn.has(family);if(reg)seenOwn.add(family);
  return {p,entry:++entry,species:sp.id,level,hp,active:true,type:null,unknownType:null,binding:null,unknownBinding:null,item:firstOwn&&typeof reg.item==='string'?id(reg.item):null};
 };
 for(const line of norm.lines){
  if(line==='|start'){atStart=true;continue;}if(!atStart)continue;
  const f=line.split('|'),[,k,who,what,extra]=f,p=slot(who);let a=actors[p];
  if(k==='turn'){const t=Number(who);if(!Number.isInteger(t)||t!==turn+1||turn>0&&upkeeps!==1)issues.push('incomplete turn/upkeep chronology');turn=t;upkeeps=0;last=null;continue;}
  if(k==='upkeep'){
   if(turn<1||++upkeeps!==1)issues.push('incomplete turn/upkeep chronology');
   for(const r of Object.values(actors))if(r.active&&r.binding){r.binding.remaining=r.binding.remaining.map(n=>n-1).filter(n=>n>0);if(!r.binding.remaining.length)r.unknownBinding='binding expired without public end';}
   last=null;continue;
  }
  if(!p)continue;
  if(['switch','drag','replace'].includes(k)){
   depart(a);a=actors[p]=current(p,what,extra);if(k==='replace')a.unknownType='unverified replaced identity';last=null;continue;
  }
  if(!a?.active)continue;
  if(k==='faint'){depart(a);last=null;continue;}
  if(['detailschange','-formechange'].includes(k)){
   const sp=dex.species.get(what?.split(',')[0]),prior=dex.species.get(a.species);
   if(sp.id!==a.species){
    // Native setSpecies resets types. Only same-family permanent Mega with
    // abilityState reinitialization has qualified consumption-reset proof.
    if(sp.isMega&&id(sp.baseSpecies)===id(prior.baseSpecies)&&k==='detailschange'){a.type=null;a.unknownType=null;}
    else if(a.type||a.unknownType||!sp.exists){a.type=null;a.unknownType='unqualified type/ability reset across form';}
    a.species=sp.id;
   }
  }
  if(k==='-mega'&&extra)a.item=id(extra);
  if(k==='-item')a.item=id(what);if(k==='-enditem')a.item='';
  if(k==='move')last={source:a,move:id(what),turn};
  if(k==='-transform')a.unknownType='Transform typing/counters not qualified';
  if(['-ability','-endability'].includes(k)&&a.type)a.unknownType='ability lifecycle changed since type activation';
  if(k==='-activate'&&['abilitymummy','abilitylingeringaroma','abilitywanderingspirit','moveskillswap','skillswap'].includes(id(what))){
   const other=slot(extra)||slot(f.slice(4).find(x=>x.startsWith('[of] '))?.slice(5));
   if(a.type)a.unknownType='ability exchange after type activation';if(actors[other]?.type)actors[other].unknownType='ability exchange after type activation';
  }
  if(k==='-start'&&what==='typechange'){
   const ability=id(f.slice(5).find(x=>x.startsWith('[from] ability: '))?.slice(16));
   const type=dex.types.get(extra),allowed=Object.values(dex.species.get(a.species).abilities||{}).map(id);
   if(typeAbilities.has(ability)&&type.exists&&type.name!=='Stellar'&&type.name!=='???'&&allowed.includes(ability)&&last?.source===a&&last.turn===turn&&!a.unknownType&&!a.type){a.type={type:type.name,ability,turn};}
   // Native silent synchronization sometimes repeats an already witnessed
   // display. It is not a new activation nor evidence of a consumed ability.
   else if(f.includes('[silent]')&&a.type?.type===extra&&!a.unknownType){}
   else a.unknownType='unqualified typechange or hidden ability lifecycle';
  }
  if(k==='-start'&&what==='typeadd'||k==='-end'&&['typechange','typeadd'].includes(what))a.unknownType='unqualified type addition/removal';
  if(k==='-activate'&&what?.startsWith('move: ')){
   const move=dex.moves.get(what.slice(6));
   if(move.volatileStatus==='partiallytrapped'){
    const source=actors[slot(f.slice(4).find(x=>x.startsWith('[of] '))?.slice(5))];
    if(move.id!=='firespin'||move.isNonstandard||!source?.active||last?.source!==source||last.move!==move.id||last.turn!==turn||source===a||a.binding){a.unknownBinding='unverified binding activation/source';}
    else {
     // Known non-Binding-Band item makes divisor8 exact. A known Binding Band
     // still depends on item suppression at activation; use residual evidence.
     a.binding={source,move:move.id,turn,remaining:[5,6],divisors:source.item!=null&&source.item!=='bindingband'?[8]:[6,8],residuals:0};
    }
   }
  }
  if(k==='-end'&&f.includes('[partiallytrapped]')){
   if(a.binding&&id(what.replace(/^move: /,''))===a.binding.move){a.binding=null;a.unknownBinding=null;}
   else if(dex.moves.get(what?.replace(/^move: /,'')).volatileStatus==='partiallytrapped')a.unknownBinding='binding end lacks matching activation';
  }
  if(k==='-damage'&&f.includes('[partiallytrapped]')){
   const move=id(f.slice(4).find(x=>x.startsWith('[from] move: '))?.slice(13));
   if(!a.binding||move!==a.binding.move)a.unknownBinding='binding residual without verified activation';
   else {a.binding.residuals++;a.binding.divisors=residualDivisors(dex,a,a.hp,what,a.binding.divisors);if(!a.binding.divisors.length)a.unknownBinding='public binding residual contradicts item/HP hypotheses';}
  }
  if(['-damage','-heal','-sethp'].includes(k))a.hp=what;
 }
 // Ordinary turn-boundary only: no mid-residual or rejection-only state.
 if(!Number.isInteger(turn)||turn<1||norm.lines.filter(l=>l.startsWith('|turn|')).at(-1)!=='|turn|'+turn||norm.lines.at(-1)!=='|turn|'+turn)issues.push('complete ordinary turn boundary required');
 const active=Object.values(actors).filter(a=>a.active),type=[],binding=[];
 const who=a=>({slot:a.p,side:relative(a.p,seat),species:a.species,entry:a.entry});
 for(const a of active){
  if(a.unknownType)issues.push(a.p+': '+a.unknownType);if(a.unknownBinding)issues.push(a.p+': '+a.unknownBinding);
  if(a.type&&!a.unknownType)type.push({...who(a),...a.type,consumed:true});
  if(a.binding&&!a.unknownBinding){
   const s=a.binding.source;
   if(!s.active||actors[s.p]!==s){issues.push(a.p+': binding source left/reentered without proved end');continue;}
   if(!a.binding.remaining.length||!a.binding.divisors.length){issues.push(a.p+': impossible binding support');continue;}
   binding.push({...who(a),source:who(s),move:a.binding.move,turn:a.binding.turn,remaining:[...a.binding.remaining],divisors:[...a.binding.divisors],residuals:a.binding.residuals});
  }
 }
 const proof=deepFreeze({schema:'md-public-type-binding-7aa-v1',seat,turn,type,binding,issues:[...new Set(issues)]});proofs.add(proof);return proof;
}
function checked(proof){if(!proofs.has(proof)||proof.issues.length)fail(proof?.issues?.join('; ')||'unverified public proof');}
// Uniform weights are deliberately NOT supplied. These are legal support
// combinations; unknown private durations remain an interval/discrete set.
function variants(proof){checked(proof);let rows=[{}];for(const t of proof.binding){rows=rows.flatMap(r=>t.remaining.flatMap(duration=>t.divisors.map(divisor=>({...r,[t.slot]:{duration,divisor}}))));}return rows;}
function prepare(scenario,ledger,proof){
 checked(proof);if(ledger.turn!==proof.turn)fail('turn mismatch');
 const sc={...scenario,own:scenario.own.map(x=>({...x})),opponent:scenario.opponent.map(x=>({...x}))},l={...ledger,pokemon:{...ledger.pokemon}};
 for(const side of ['own','opponent']){
  l.pokemon[side]={};
  for(const [sp,r] of Object.entries(ledger.pokemon?.[side]||{})){
   const v={...r.volatiles};
   // Legacy generic pseudo-volatiles are not evidence. If an active legacy
   // marker has no corresponding public proof, gate rather than erase.
   if(sc[side].some(m=>m.species===sp)){
    if(v.typechange&&!proof.type.some(t=>t.side===side&&t.species===sp))fail('legacy typechange without proof');
    if(v.partiallytrapped&&!proof.binding.some(t=>t.side===side&&t.species===sp))fail('legacy binding without proof');
    if(v.typeadd||v.transform)fail('unqualified additional type/transform');
   }
   delete v.typechange;delete v.partiallytrapped;l.pokemon[side][sp]={...r,volatiles:v};
  }
 }
 for(const t of [...proof.type,...proof.binding])if(!sc[t.side].some(m=>m.species===t.species)||!l.pokemon[t.side][t.species])fail('active evidence missing from modeled board');
 for(const t of proof.type){
  const row=sc[t.side].find(m=>m.species===t.species),r=l.pokemon[t.side][t.species];
  if(r.ability_suppressed||r.ability_replaced||r.ability&&id(r.ability)!==t.ability)fail('incompatible known ability lifecycle');
  row.ability=t.ability;r.ability=t.ability;r.ability_evidence='verified current-entry native public type activation';
  r.volatiles.typechange={type:t.type,ability:t.ability,consumed:true,turn:t.turn};
 }
 for(const t of proof.binding)l.pokemon[t.side][t.species].volatiles.partiallytrapped={source:t.source,move:t.move,turn:t.turn,remaining:[...t.remaining],divisors:[...t.divisors]};
 return {scenario:sc,ledger:l};
}
function createPosition(owner,scenario,ledger,proof,assignment,index=0){
 pin(owner);checked(proof);
 const all=variants(proof);
 if(!assignment){if(all.length!==1)fail('binding duration/divisor uncertain: explicit support world required');assignment=all[0];}
 if(!all.some(a=>Object.keys(a).length===Object.keys(assignment).length&&Object.entries(a).every(([k,v])=>assignment[k]?.duration===v.duration&&assignment[k]?.divisor===v.divisor)))fail('binding assignment outside public support');
 const p=prepare(scenario,ledger,proof),b=Fire.createPosition(owner,p.scenario,p.ledger,index);
 try{
  const mon=t=>b.sides[t.side==='own'?0:1].active.find(m=>m&&!m.fainted&&m.species.id===t.species);
  for(const t of proof.type){const m=mon(t);if(!m||m.ability!==t.ability||!m.setType(t.type)||m.getTypes().join('/')!==t.type)fail('native type hydration failed');m.abilityState[t.ability]=true;}
  for(const t of proof.binding){
   const m=mon(t),source=mon(t.source),v=assignment[t.slot],move=b.dex.moves.get(t.move);
   if(!m||!source||!source.isActive||source.hp<=0||!source.activeTurns||move.id!=='firespin'||move.volatileStatus!=='partiallytrapped')fail('native binding source/target incompatible');
   // Do not run onStart (random duration/item at current time, damage already
   // occurred). The exact native running condition uses only these fields.
   m.volatiles.partiallytrapped=b.initEffectState({id:'partiallytrapped',target:m,source,sourceSlot:source.getSlot(),sourceEffect:move,duration:v.duration,boundDivisor:v.divisor});
  }
  if(proof.type.length||proof.binding.length){
   // Native next-turn TrapPokemon recomputation, now AFTER current types and
   // binding are restored. Preserve ordinary native immunity and Shed Shell.
   for(const m of b.getAllActive()){
    m.trapped=m.maybeTrapped=false;b.runEvent('TrapPokemon',m);
    if(!m.knownType||m.runTrappingImmunity())b.runEvent('MaybeTrapPokemon',m);
    for(const x of m.moveSlots){x.disabled=false;x.disabledSource='';}
    b.runEvent('DisableMove',m);for(const x of m.moveSlots)b.singleEvent('DisableMove',b.dex.getActiveMove(x.id),null,m);
   }
   b.makeRequest('move');
  }
  return b;
 }catch(e){b.destroy();throw e;}
}
module.exports={evidence,variants,prepare,createPosition,possibleHp,residualDivisors};
