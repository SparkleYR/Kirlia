'use strict';
// Pure structural FEATURE builder. Input opposing registration is an earlier
// source-linked hypothetical six, not an actual hidden opponent. Numbers here
// are not damage, order, probability or tactical win guarantees.
const {createHash}=require('node:crypto'),id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,''),hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const TYPES=['Normal','Fire','Water','Electric','Grass','Ice','Fighting','Poison','Ground','Flying','Psychic','Bug','Rock','Ghost','Dragon','Dark','Steel','Fairy'],STATS=['hp','atk','def','spa','spd','spe'];
const supportMoves={tailwind:['tailwind'],room:['trickroom'],fake:['fakeout'],priority:['quickattack','extremespeed','suckerpunch','grassyglide','aquajet','machpunch','bulletpunch','iceshard','shadowsneak','firstimpression','vacuumwave','watershuriken'],redirect:['followme','ragepowder'],protect:['protect','detect','kingsshield','spikyshield','silktrap','banefulbunker','burningbulwark'],pivot:['uturn','voltswitch','partingshot','flipturn','chillyreception'],screens:['reflect','lightscreen','auroraveil'],setup:['swordsdance','nastyplot','dragondance','quiverdance','calmmind','bulkup','irondefense'],recover:['recover','roost','moonlight','synthesis','shoreup','slackoff','pain split','strengthsap'],haze:['haze','clearsmog'],wide:['wideguard'],help:['helpinghand'],speedDrop:['icywind','electroweb','rocktomb','bulldoze','lowsweep','stringshot']};
const abilities={intimidate:['intimidate'],priorityStop:['armortail','queenlymajesty','dazzling'],prankster:['prankster'],redirectAbility:['stormdrain','lightningrod'],levitate:['levitate'],commander:['commander'],rain:['drizzle'],sun:['drought'],sand:['sandstream'],snow:['snowwarning'],rainSpeed:['swiftswim'],sunSpeed:['chlorophyll'],sandSpeed:['sandrush'],snowSpeed:['slushrush'],fakeGuard:['innerfocus'],unburden:['unburden'],terrain:['grassysurge','electricsurge','psychicsurge','mistysurge'],weatherPressure:['solarpower','sandsforce','sandforce'],adapt:['adaptability']};
const itemFlags={scarf:['choicescarf'],choiceDamage:['choiceband','choicespecs'],vest:['assaultvest'],sash:['focussash'],clear:['clear amulet','clearamulet'],berry:['sitrusberry','lum berry','lumberry','shucaberry','occaberry','yacheberry'],leftovers:['leftovers'],seed:['grassyseed','psychicseed','electricseed','mistyseed'],orb:['lifeorb']};
const dyn=new Set(['weatherball','terablast','terastarstorm','judgment','revelationdance','ivycudgel','technoblast','multiattack','ragingbull','naturalgift','hiddenpower','terraintype','aurawheel']);
function order(s){return typeof s==='string'&&/^[1-6]{4}$/.test(s)&&new Set(s).size===4;}
function plain(m){if(!m||typeof m!=='object'||typeof m.species!=='string'||typeof m.item!=='string'||typeof m.ability!=='string'||!m.ability||typeof m.nature!=='string'||!m.nature||!Array.isArray(m.moves)||m.moves.length!==4||!m.moves.every(x=>typeof x==='string')||!m.evs)return null;
 const evs=Object.fromEntries(STATS.map(k=>[k,m.evs[k]??0]));if(!Object.values(evs).every(x=>Number.isInteger(x)&&x>=0&&x<=32)||Object.values(evs).reduce((a,b)=>a+b,0)>66)return null;
 return {species:m.species,item:m.item,ability:m.ability,nature:m.nature,moves:m.moves.slice(),evs,level:m.level??50,spSource:m.spSource??'source-imputed',formOnMega:m.formOnMega??undefined};}
const edge=(d,type,s)=>d.getImmunity(type,s)?2**d.getEffectiveness(type,s):0;
const sum=x=>x.reduce((a,b)=>a+b,0),avg=x=>x.length?sum(x)/x.length:0,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function describe(dex,statFn,m){
 const row=plain(m);if(!row)throw Error('incomplete joint source or own registration');
 const base=dex.species.get(row.species),item=dex.items.get(row.item),ab=dex.abilities.get(row.ability),nature=dex.natures.get(row.nature);
 if(!base.exists||base.isNonstandard||base.isMega||base.battleOnly||(row.item&&!item.exists)||!ab.exists||!Object.values(base.abilities||{}).map(id).includes(ab.id)||!nature.exists||id(base.id)!==id(row.species))throw Error('invalid registered native species/item/ability/nature');
 const possible=item.megaStone?.[base.name],mega=possible?dex.species.get(possible):null;
 if((row.formOnMega!==undefined&&id(row.formOnMega)!==id(possible))||(mega&&(!mega.exists||!mega.isMega||id(mega.baseSpecies)!==id(base.baseSpecies))))throw Error('bad native stone form association');
 const forms=[base,...(mega?[mega]:[])],stats=forms.map(f=>statFn(f.baseStats,row));
 if(stats.some(s=>STATS.some(k=>!Number.isFinite(s[k]))))throw Error('native point computation unavailable');
 const moves=row.moves.map(m=>dex.moves.get(m));if(moves.some(m=>!m.exists))throw Error('unknown move');
 const regularMoves=moves.filter(m=>m.category!=='Status'&&!dyn.has(m.id)&&TYPES.includes(m.type));
 // Conditional Mega types and stats are separate from the registered form.
 // Do not treat simultaneous Mega of both leaders or priority as guaranteed.
 const knownAbilities=[ab.id,...(mega?Object.values(mega.abilities||{}).map(id):[])],conv={aerilate:'Flying',pixilate:'Fairy',refrigerate:'Ice',galvanize:'Electric'},moveTypes=[...new Set(regularMoves.flatMap(m=>[m.type,...(m.type==='Normal'?knownAbilities.filter(a=>conv[a]).map(a=>conv[a]):[]),...(m.flags?.sound&&knownAbilities.includes('liquidvoice')?['Water']:[])]))],moveIds=new Set(moves.map(m=>m.id)),feat={};
 for(const [i,k] of STATS.entries()){feat['base_'+k]=stats[0][k]/200;feat['megaDelta_'+k]=((stats[1]?.[k]??stats[0][k])-stats[0][k])/100;}
 feat.megaOption=Number(!!mega);feat.spUnknown=Number(!['published','own-exact'].includes(row.spSource));feat.variableTypeMoves=moves.filter(m=>dyn.has(m.id)).length/4;
 feat.maxPhysical=clamp(Math.max(0,...regularMoves.filter(m=>m.category==='Physical').map(m=>m.basePower))/150,0,2);
 feat.maxSpecial=clamp(Math.max(0,...regularMoves.filter(m=>m.category==='Special').map(m=>m.basePower))/150,0,2);
 feat.statusMoves=moves.filter(m=>m.category==='Status').length/4;feat.positiveNativePriority=moves.filter(m=>m.priority>0).length/4;feat.spreadNative=moves.filter(m=>['allAdjacent','allAdjacentFoes'].includes(m.target)).length/4;
 for(const [k,ids] of Object.entries(supportMoves))feat['move_'+k]=Number(ids.some(z=>moveIds.has(id(z))));
 for(const [k,ids] of Object.entries(abilities)){
  const wanted=ids.map(id);feat['ability_'+k]=Number(wanted.includes(ab.id));feat['potentialMegaAbility_'+k]=Number(!!mega&&Object.values(mega.abilities||{}).some(a=>wanted.includes(id(a))));
 }
 for(const [k,ids] of Object.entries(itemFlags))feat['item_'+k]=Number(ids.map(id).includes(item.id));
 for(const t of TYPES){feat['baseType_'+t]=Number(base.types.includes(t));feat['megaType_'+t]=Number(!!mega&&mega.types.includes(t));feat['offType_'+t]=Number(moveTypes.includes(t));}
 return {row,base,forms,stats,moves,moveTypes,feat};
}
function allSided(dex,statFn,team,source){
 if(!Array.isArray(team)||team.length!==6)throw Error('six jointly supported sets required');
 const out=team.map(x=>describe(dex,statFn,{...x,spSource:x.spSource??source})),items=out.map(m=>id(m.row.item)).filter(Boolean);if(new Set(out.map(m=>id(m.base.baseSpecies))).size!==6||new Set(items).size!==items.length)throw Error('duplicate source family/item clause');
 return out;
}
const plan=(team,o)=>{if(!order(o))throw Error('raw preview plan expected');return [...o].map(i=>team[+i-1]);};
function featurePlan(dex,own,foe,memo=null){
 const L={},put=(k,v)=>{if(!Number.isFinite(v))throw Error('nonfinite feature '+k);L[k]=v;},desc=(pref,team)=>{for(const [i,m] of team.entries())for(const [k,v] of Object.entries(m.feat))put(pref+i+'_'+k,v);};desc('o',own);desc('f',foe);
 // Type-chart stress only. Dynamic-type/ability effects intentionally do not
 // become a purported exact damage/Speed feature.
 function typeStress(a,b){
  const prior=memo?.get(a)?.get(b);if(prior)return prior;const v=a.moveTypes.flatMap(t=>b.forms.map(s=>edge(dex,t,s))),z={max:Math.max(0,...v),mean:avg(v)};if(memo){if(!memo.has(a))memo.set(a,new WeakMap());memo.get(a).set(b,z);}return z;
 }
 for(let i=0;i<4;i++)for(let j=0;j<4;j++){
  const a=own[i],b=foe[j],x=typeStress(a,b),y=typeStress(b,a),p='match_'+i+'_'+j+'_';
  put(p+'typeOutMax',x.max/4);put(p+'typeOutMean',x.mean/4);put(p+'typeInMax',y.max/4);put(p+'typeInMean',y.mean/4);
  put(p+'baseSpeedDelta',(a.stats[0].spe-b.stats[0].spe)/200);
  const as=a.stats.map(s=>s.spe),bs=b.stats.map(s=>s.spe);put(p+'anyFormSpeedLow',(Math.min(...as)-Math.max(...bs))/200);put(p+'anyFormSpeedHigh',(Math.max(...as)-Math.min(...bs))/200);
 }
 function synergy(prefix,team,other){
  const leads=team.slice(0,2),bench=team.slice(2),otherLeads=other.slice(0,2),flag=(mx,k)=>mx.some(m=>m.feat[k]===1);
  put(prefix+'megaChoice',sum(team.map(x=>x.feat.megaOption))/4);
  put(prefix+'commander',Number(team.some(m=>m.base.id==='dondozo')&&team.some(m=>m.feat.ability_commander)));
  put(prefix+'commanderLeads',Number(leads.some(m=>m.base.id==='dondozo')&&leads.some(m=>m.feat.ability_commander)));
  for(const weather of ['rain','sun','sand','snow']){
   put(prefix+weather+'Core',Number(flag(team,'ability_'+weather)&&flag(team,'ability_'+weather+'Speed')));
   put(prefix+weather+'LeadCore',Number(flag(leads,'ability_'+weather)&&flag(leads,'ability_'+weather+'Speed')));
  }
  put(prefix+'roomSpeed',flag(team,'move_room')?avg(team.map(m=>1-clamp(m.stats[0].spe/200,0,1))):0);
  put(prefix+'windSpeed',flag(team,'move_tailwind')?avg(team.map(m=>clamp(m.stats[0].spe/200,0,1))):0);
  put(prefix+'fakeSpeedSupport',Number(flag(leads,'move_fake')&&(flag(leads,'move_tailwind')||flag(leads,'move_room')||flag(leads,'move_setup'))));
  put(prefix+'redirectSetup',Number(flag(leads,'move_redirect')&&flag(leads,'move_setup')));
  put(prefix+'benchAnswer',avg(otherLeads.map(m=>1-Math.min(...bench.map(n=>typeStress(m,n).max))/4)));
  put(prefix+'standbyCoverage',avg(other.map(m=>Math.max(...bench.map(n=>typeStress(n,m).max))/4)));
  put(prefix+'fourCoverageFloor',Math.min(...other.map(m=>Math.max(...team.map(n=>typeStress(n,m).max))/4)));
 }
 synergy('own_',own,foe);synergy('foe_',foe,own);return L;
}
function verifyHypothesis(dex,statFn,hypothetical,publicOpponentSpecies){
 if(!hypothetical||hypothetical.kind!=='source-linked-hypothesis'||!Array.isArray(hypothetical.registration)||!Array.isArray(hypothetical.sourceRefs)||hypothetical.sourceRefs.length!==6||hypothetical.sourceRefs.some(x=>typeof x!=='string'||!x)||Object.keys(hypothetical).some(k=>!['kind','registration','sourceRefs','sourceEpoch'].includes(k)))throw Error('conditional linked-source full six required; actual hidden roster/unknown not a default');
 const foe=allSided(dex,statFn,hypothetical.registration,'source-imputed');if(!Array.isArray(publicOpponentSpecies)||publicOpponentSpecies.length!==6||foe.some((m,i)=>id(m.row.species)!==id(publicOpponentSpecies[i])))throw Error('conditional world incompatible with displayed six and raw order');return foe;
}
function encodePair(x,a,provider){
 if(!['actor','independent','scripted-fixture'].includes(provider))throw Error('qualified provider-specific conditional context required');
 const rawNames=Object.keys(x),names=[],values=[];
 // Compact, regularized shared feature trunk plus a small provider-specific
 // residual feature block. Avoid a provider-specific copy of every slot/type
 // category. Type matchups already summarize the raw type union.
 const providerFields=new Set(['own_benchAnswer','own_standbyCoverage','own_fourCoverageFloor','own_commanderLeads','own_fakeSpeedSupport','own_redirectSetup','own_roomSpeed','own_windSpeed','foe_fourCoverageFloor','match_0_0_baseSpeedDelta','match_1_1_baseSpeedDelta','match_0_1_typeOutMax','match_1_0_typeOutMax']);
 for(const n of rawNames){if((n.startsWith('f')&&!n.startsWith('foe_'))||/_megaType_|_baseType_|_offType_|_potentialMegaAbility_/.test(n))continue;const d=x[n]-a[n];names.push('delta_'+n);values.push(d);if(providerFields.has(n))for(const p of ['actor','independent','scripted-fixture']){names.push(p+'_'+n);values.push(provider===p?d:0);}}
 // Context interactions for raw lead maps and known priority/speed or
 // condition changes; every feature equals zero for candidate===anchor.
 const interactions=['f0_base_spe','f1_base_spe','f0_megaOption','f1_item_scarf','f0_move_room','f1_move_tailwind','foe_commander','foe_rainCore','foe_sunCore','foe_sandCore','foe_snowCore','foe_fourCoverageFloor'];
 for(const root of ['o0_base_spe','o1_base_spe','o0_megaDelta_spe','o1_megaDelta_spe','own_benchAnswer','own_standbyCoverage','own_fourCoverageFloor','own_commanderLeads','own_fakeSpeedSupport','own_redirectSetup'])for(const ctx of interactions){names.push(root+'×'+ctx);values.push((x[root]-a[root])*(a[ctx]??0));}
 return {schema:'preview-conditional-regret-features-v1',names,featureHash:hash(names),x:values,semantics:'structural paired candidate minus stock features on a represented source hypothesis; no actual hidden facts or predicted odds'};
}
function features(input={}){
 const allowed=['dex','statFn','ownRegistration','hypothetical','publicOpponentSpecies','candidate','anchor','opponentOrder','provider'];if(Object.keys(input).some(k=>!allowed.includes(k)))throw Error('unexpected truth/label or feature input field');
 const {dex,statFn,ownRegistration,hypothetical,publicOpponentSpecies,candidate,anchor,opponentOrder,provider}=input;
 if(typeof statFn!=='function')throw Error('native stat callback required');
 const own=allSided(dex,statFn,ownRegistration,'own-exact'),foe=verifyHypothesis(dex,statFn,hypothetical,publicOpponentSpecies);
 const f=plan(foe,opponentOrder);return encodePair(featurePlan(dex,plan(own,candidate),f),featurePlan(dex,plan(own,anchor),f),provider);
}
// Cache only pure immutable STRUCTURAL feature rows for an explicitly provided
// public root and one legal SOURCE hypothesis. No native outcome, policy
// choice, actual opponent, transcript, hidden state or forecast probability.
function prepare(input={}){
 if(Object.keys(input).some(k=>!['dex','statFn','ownRegistration','publicOpponentSpecies'].includes(k)))throw Error('unexpected prepared root input');
 const {dex,statFn,ownRegistration,publicOpponentSpecies}=input;
 if(typeof statFn!=='function')throw Error('native stat callback required');
 const own=allSided(dex,statFn,ownRegistration,'own-exact');
 return {world(hypothetical){const foe=verifyHypothesis(dex,statFn,hypothetical,publicOpponentSpecies),memo=new WeakMap(),vectors=new Map();
  function row(o,f){if(!order(o)||!order(f))throw Error('raw preview plan expected');const k=o+'|'+f;if(!vectors.has(k))vectors.set(k,featurePlan(dex,plan(own,o),plan(foe,f),memo));return vectors.get(k);}
  return {features({candidate,anchor,opponentOrder,provider}){return encodePair(row(candidate,opponentOrder),row(anchor,opponentOrder),provider);},structuralRows(){return vectors.size;}};
 }};
}
module.exports={features,prepare,describe,featurePlan,order,hash,STATS};
