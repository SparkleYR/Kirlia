'use strict';
// Only named positive marginals missing from exact published registrations; no composed sets.
const fs=require('node:fs'),path=require('node:path');
const {runtime,FORMAT}=require('../../tools/offline_arena.cjs');
const {hash}=require('../meta_only/build_prior.cjs');
const studyPath=path.join(__dirname,'../meta_ranked/gap-study.json');
const auditPath=path.join(__dirname,'../meta_ranked/native-gap-audit.json');
const MAX=5, id=x=>String(x).toLowerCase().replace(/[^a-z0-9]/g,'');
const duration={terrainextender:['grassyterrain','psychicterrain','electricterrain','mistyterrain'],damprock:['raindance'],heatrock:['sunnyday'],smoothrock:['sandstorm'],icyrock:['snowscape'],lightclay:['reflect','lightscreen','auroraveil']};
const speedItems={choicescarf:1.5,ironball:0.5};
const orderItems={quickclaw:'An active Quick Claw can sometimes change order within the same priority bracket; not extra Speed and not a guaranteed activation.',
 laggingtail:'When active, Lagging Tail can make the holder act late within the same priority bracket; no Speed value is implied.',
 fullincense:'When active, Full Incense can make the holder act late within the same priority bracket; no Speed value is implied.'};
const itemChecks={focussash:['onDamage','At full HP with active Focus Sash, a single otherwise lethal qualifying hit can leave 1 HP; later hits or other effects can still KO.'],
 airballoon:['onDamagingHit','An active Air Balloon can grant Ground immunity until popped; gravity and other mechanics can change grounding.'],
 rockyhelmet:['onDamagingHit','An eligible contact hit into an active Rocky Helmet can damage the attacker.'],
 shucaberry:['onSourceModifyDamage','An active unconsumed Shuca Berry can reduce qualifying super-effective Ground damage.'],
 ejectbutton:['onAfterMoveSecondary','A qualifying damaging move can trigger a switch via active Eject Button if switching is possible.']};
const abilityChecks={chlorophyll:['onModifySpe','When active in qualifying sun, Chlorophyll can boost Speed.'],
 swiftswim:['onModifySpe','When active in qualifying rain, Swift Swim can boost Speed.'],
 slushrush:['onModifySpe','When active in qualifying snow, Slush Rush can boost Speed.'],
 sandrush:['onModifySpe','When active in qualifying sand, Sand Rush can boost Speed.'],
 unburden:['onModifySpe','Under a qualifying item-loss activation, active Unburden can boost Speed; possession of a seed alone is not activation.'],
 prankster:['onModifyPriority','Active Prankster can raise the priority of eligible status moves; target immunities and field rules still matter.'],
 heatproof:['onSourceModifyAtk','Active Heatproof can reduce qualifying Fire damage; exact damage depends on the move and field.'],
 reckless:['onBasePower','Active Reckless can boost qualifying recoil/crash attack power; not all moves.'],
 unnerve:['onFoeTryEatItem','Active Unnerve can prevent opposing Berries from being eaten.'],
 competitive:['onAfterEachBoost','A qualifying opponent-caused stat drop can trigger a Special Attack increase with active Competitive.'],
 moxie:['onSourceAfterFaint','A qualifying knockout by its attack can increase Attack with active Moxie.'],
 pressure:['onDeductPP','Active Pressure can cause qualifying targeted moves to consume extra PP.'],
 pickpocket:['onAfterMoveSecondary','Qualifying contact with active Pickpocket can lead to held-item transfer; not guaranteed.']};
const orderMoves=new Set(['scaryface','icywind','electroweb','tailwind','trickroom','thunderwave','nuzzle','bulldoze','lowsweep','quash','afteryou']);
const weatherMoves=new Set(['raindance','sunnyday','sandstorm','snowscape','grassyterrain','psychicterrain','electricterrain','mistyterrain','reflect','lightscreen','auroraveil']);
const setupMoves=new Set(['psychup','calmmind','swordsdance','dragondance','nastyplot','bulkup','amnesia','irondefense','taunt','encore','haze','clearsmog','toxicspikes','stealthrock']);
function bounds(b,s,natures,mult=1){
 const vals=[];for(const nature of natures)for(let spe=0;spe<=32;spe++){
  const n=b.statModify(s.baseStats,{nature,evs:{spe},level:50},'spe');vals.push(b.modify(n,mult));
 }return {min:Math.min(...vals),max:Math.max(...vals),speedPointEnvelope:[0,32]};
}
function fact(b,s,category,row){
 const d=b.dex,k=id(row.name),p=row.reportedPercent;
 if(!(p>0))return null;
 if(category==='held_item'){
  const item=d.items.get(k);if(!item.exists)return null;
  if(duration[k]){const conditions=duration[k].map(c=>{
   const v=d.conditions.get(c),screen=['reflect','lightscreen','auroraveil'].includes(c);
   const probe=active=>screen?v.durationCallback.call(b,null,{hasItem:n=>active&&n===k}):v.durationCallback.call(b,{hasItem:n=>active&&n===k});
   return {field:c,ordinary:probe(false),ifItemActiveAtCreation:probe(true)};
  });if(!conditions.every(x=>x.ordinary===5&&x.ifItemActiveAtCreation===8))throw Error('duration hook changed');
   return {tier:100,kind:'duration',conditions,condition:'If the holder is the relevant setter and this item was active when the effect was created; not the actual remaining timer.'};}
  if(speedItems[k]&&typeof item.onModifySpe==='function')return {tier:95,kind:'intrinsic-speed-item',form:s.name,multiplier:speedItems[k],range:bounds(b,s,['Brave','Serious','Timid'],speedItems[k]),condition:'Unboosted level-50 current base form, unknown legal nature and Speed points, item active, no other Speed modifiers. Not current field order.'};
  if(orderItems[k]&&typeof item.onFractionalPriority==='function')return {tier:94,kind:'fractional-order',condition:orderItems[k]};
  if(itemChecks[k]&&typeof item[itemChecks[k][0]]==='function'&&p>=.1)return {tier:76,kind:'item-interaction',condition:itemChecks[k][1]};
 }
 if(category==='move'){
  const m=d.moves.get(k);if(!m.exists)return null;
  let tier=m.priority!==0?93:orderMoves.has(k)?92:weatherMoves.has(k)?90:m.selfSwitch?82:setupMoves.has(k)?78:p>=3?64:0;
  if(tier&&p>=.5)return {tier,kind:'move-property',type:m.type,moveCategory:m.category,basePriority:m.priority,targetPattern:m.target,
   ...(m.boosts?.spe!==undefined?{speedStageChangeIfApplied:m.boosts.spe}:{}),
   ...(m.secondary?.boosts?.spe!==undefined?{speedStageSecondaryIfApplied:m.secondary.boosts.spe}:{}),
   ...(m.selfSwitch?{switchEffect:true}:{}),...(m.weather?{weather:m.weather}:{}),...(m.terrain?{terrain:m.terrain}:{}),
   condition:'Properties of the move if known and legally selected. Actual priority, target, execution, effect and damage depend on board, locks, ability, item and later actions.'};
 }
 if(category==='ability'&&abilityChecks[k]&&p>=.2&&typeof d.abilities.get(k)[abilityChecks[k][0]]==='function')return {tier:85,kind:'ability-condition',condition:abilityChecks[k][1]};
 if(category==='stat_alignment'){
  const n=d.natures.get(k);if(n.exists&&(n.plus==='spe'||n.minus==='spe')&&p>=.5){
   const forms=[s.name,...(s.otherFormes||[]).filter(x=>d.species.get(x).isMega)];return {tier:74,kind:'intrinsic-speed-nature',
      rangeByForm:Object.fromEntries(forms.map(f=>[f,bounds(b,d.species.get(f),[n.name])])),
      condition:'Unboosted level-50 Speed given this one nature with unknown legal Speed points; item/ability/field state unspecified.'};
  }
 }
 return null;
}
function build(){
 const aBytes=fs.readFileSync(auditPath),sBytes=fs.readFileSync(studyPath),a=JSON.parse(aBytes),s=JSON.parse(sBytes);
 if(a.priorSha256!==s.priorSha256||a.records.length!==s.records.length)throw Error('mismatched frozen audits');
 const o=runtime(),b=new o.sim.Battle({formatid:FORMAT,seed:[1,2,3,4],send(){}}),species={};
 let eligible=0;
 try{for(let i=0;i<s.records.length;i++){
  const r=s.records[i],mech=a.records[i],sp=b.dex.species.get(r.species);if(sp.name!==mech.species)throw Error('species order changed');
  const raw=[];
  for(const [category,g] of Object.entries(r.coverage)){
   const examples=[...g.largestGapExamples,...(category==='held_item'?r.timingItems.filter(x=>g.absentNames.includes(x.name)):[])];
   const seen=new Set();for(const x of examples){
    const key=id(x.name);if(seen.has(key))continue;seen.add(key);
    const w=mech.gaps[category].find(x=>id(x.sourceName)===key&&x.status==='single-field legal witness');if(!w)continue;
    const f=fact(b,sp,category,x);if(!f)continue;eligible++;
    const {tier,...conditional}=f;raw.push({field:category,label:x.name,id:key,reportedPercent:x.reportedPercent,rank:x.rank,tier,conditional});
   }
  }
  raw.sort((a,b)=>b.tier-a.tier||b.reportedPercent-a.reportedPercent||a.rank-b.rank||a.id.localeCompare(b.id));
  const chosen=[],counts={};for(const c of raw)if(!counts[c.field]){chosen.push(c);counts[c.field]=1;}
  for(const c of raw)if(chosen.length<MAX&&!chosen.includes(c)&&(counts[c.field]||0)<3){chosen.push(c);counts[c.field]=(counts[c.field]||0)+1;}
  chosen.sort((a,b)=>b.tier-a.tier||b.reportedPercent-a.reportedPercent||a.rank-b.rank||a.id.localeCompare(b.id));
  if(chosen.length)species[sp.id]={species:sp.name,source:r.source,sourceSha256:r.sha256,eligible:raw.length,facts:chosen};
 }}finally{b.destroy();}
 return {schema:'kirlia.md.ranked-marginal-extension.v1',date:s.date,upstreamPopulation:s.upstreamPopulation,attribution:s.attribution,
  sourceStudySha256:hash(sBytes),nativeAuditSha256:hash(aBytes),priorSha256:s.priorSha256,selection:'Strictly positive displayed missing field with native single-field witness; selected material mechanism, at most five/species, at most three/category; no joint build or field weight.',
  eligible,selected:Object.values(species).reduce((n,v)=>n+v.facts.length,0),species};
}
if(require.main===module){const dest=process.argv[2];if(!dest)throw Error('provide output path');const x=build();fs.writeFileSync(dest,JSON.stringify(x,null,2)+'\n');console.log('selected',x.selected,'of',x.eligible,'facts across',Object.keys(x.species).length,'species');}
module.exports={build};
