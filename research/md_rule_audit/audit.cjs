'use strict';
// Official public regulation + bounded independent native old/new checks.
// Commander target mechanics intentionally excluded; separate migration research.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const FORMAT='gen9championsvgc2026regmd';
const EXPECTED=['362d3972f02ecc7a1cf69de7d4415e37754202df','7aa073fb2e466ad984fa24619312f87e42543a46'];
const prior=require('../meta_only/observed-sets.json'),registrations=require('../meta_only/registration-teams.json');
const gaps=require('../meta_ranked/native-gap-audit.json'),catalog=require('../meta_marginal/catalog.json');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex'),id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const movesExpected={rockslide:{accuracy:95,flinch:20},screech:{accuracy:100},steelwing:{accuracy:100},metalsound:{accuracy:100},frostbreath:{accuracy:100}};
const learn=[
 ...['Alakazam','Starmie','Mr. Mime','Mawile','Altaria','Castform','Absol','Roserade','Weavile','Rotom','Rotom-Heat','Rotom-Wash','Rotom-Frost','Rotom-Fan','Rotom-Mow','Liepard','Musharna','Audino','Cofagrigus','Slurpuff','Drampa','Annihilape'].map(s=>[s,'Psych Up']),
 ['Emboar','Slack Off'],['Beedrill','Roost'],['Hydreigon','Roost'],['Emolga','Tailwind'],['Umbreon','Wonder Room'],
 ...['Vaporeon','Jolteon','Flareon','Espeon','Umbreon','Leafeon','Glaceon'].map(s=>[s,'Play Rough'])
];
const removed=[['Politoed','Pound'],['Archaludon','Mirror Coat'],['Archaludon','Metal Burst'],['Dondozo','Fissure'],['Dondozo','Yawn']];
const forms={
 '0026-001':'Raichu-Alola','0038-001':'Ninetales-Alola','0053-001':'Persian-Alola','0059-001':'Arcanine-Hisui','0080-002':'Slowbro-Galar',
 '0128-001':'Tauros-Paldea-Combat','0128-002':'Tauros-Paldea-Blaze','0128-003':'Tauros-Paldea-Aqua','0157-001':'Typhlosion-Hisui','0199-001':'Slowking-Galar',
 '0479-000':'Rotom','0479-001':'Rotom-Heat','0479-002':'Rotom-Wash','0479-003':'Rotom-Frost','0479-004':'Rotom-Fan','0479-005':'Rotom-Mow',
 '0503-001':'Samurott-Hisui','0571-001':'Zoroark-Hisui','0618-001':'Stunfisk-Galar','0658-001':'Greninja-Bond','0666-018':'Vivillon-Fancy','0670-005':'Floette-Eternal',
 '0678-000':'Meowstic','0678-001':'Meowstic-F','0706-001':'Goodra-Hisui','0711-000':'Gourgeist','0711-001':'Gourgeist-Small','0711-002':'Gourgeist-Large','0711-003':'Gourgeist-Super',
 '0713-001':'Avalugg-Hisui','0724-001':'Decidueye-Hisui','0745-000':'Lycanroc','0745-001':'Lycanroc-Midnight','0745-002':'Lycanroc-Dusk','0849-000':'Toxtricity','0849-001':'Toxtricity-Low-Key',
 '0876-000':'Indeedee','0876-001':'Indeedee-F','0902-000':'Basculegion','0902-001':'Basculegion-F','0925-001':'Maushold-Four','0931-002':'Squawkabilly-Yellow',
 '0978-000':'Tatsugiri','0978-001':'Tatsugiri-Droopy','0978-002':'Tatsugiri-Stretchy'
};
function loader(root,expected){root=path.resolve(root);const rev=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();assert.equal(rev,expected);const sim=require(path.join(root,'dist/sim'));return {root,rev,sim,d:sim.Dex.mod('champions'),v:sim.TeamValidator.get(FORMAT)};}
function eligible({d,v},s){return s.exists&&!v.checkSpecies({name:s.name,ability:Object.values(s.abilities)[0]},s,s,{});}
function legalAudit(ctx,official){
 const {d,v}=ctx,officialItems=new Set(official.items.rows.map(id)),nativeItems=new Set(d.items.all().filter(x=>x.id&&!v.checkItem({name:'Audit'},x,{})).map(x=>x.id));
 const ids=new Set(),num=new Set(),mismatch=[];
 for(const [code,,name] of official.pokemon.rows){
  const mapped=forms[code]||name,s=d.species.get(mapped);num.add(+code.split('-')[0]);
  if(!s.exists||s.num!==+code.split('-')[0]||!eligible(ctx,s))mismatch.push({code,name,mapped,exists:s.exists,number:s.num,reason:s.exists?v.checkSpecies({name:s.name},s,s,{}):'unrecognized'});
  else ids.add(s.id);
 }
 const nativeForms=d.species.all().filter(s=>eligible(ctx,s));
 const missingBaseNumbers=[...new Set(nativeForms.map(s=>s.num))].filter(n=>!num.has(n)).sort((a,b)=>a-b);
 const unmatchedLegalForms=nativeForms.filter(s=>!ids.has(s.id));
 const extraOnlyBattle=unmatchedLegalForms.filter(s=>!num.has(s.num)).map(s=>{
  const move=d.species.getMovePool(s.id).values().next().value;
  const required=s.requiredItem||s.requiredItems?.[0],items=['Sitrus Berry',...(required?[required]:[])];
  return {form:s.name,battleOnly:s.battleOnly,attempts:items.map(item=>{const reason=v.validateSet({species:s.name,item,ability:Object.values(s.abilities)[0],nature:'Adamant',moves:[move||'Protect'],evs:{hp:1}},{});return {item,legal:!reason,reason:reason?.[0]||null};})};
 });
 // Official page may group colors/patterns even when native exposes separate labels.
 // Compare level-50 mechanical species essentials and legal move-pool to a mapped same-number entry.
 const registered=[...ids].map(k=>d.species.get(k));
 const mechanicsKey=s=>JSON.stringify({stats:s.baseStats,types:s.types,abilities:s.abilities,pool:[...d.species.getMovePool(s.id)].sort()});
 const extraVariantEquivalence=unmatchedLegalForms.filter(s=>!s.isMega&&!s.battleOnly).map(s=>({form:s.name,equivalentMapped:registered.filter(r=>r.num===s.num&&mechanicsKey(r)===mechanicsKey(s)).map(r=>r.name)}));

 const formGroups={megaOrBattleOnly:0,cosmeticOrOtherVariant:0};
 for(const s of unmatchedLegalForms)formGroups[s.isMega||s.battleOnly?'megaOrBattleOnly':'cosmeticOrOtherVariant']++;
 function moveSet(s,m){const sp=d.species.get(s);return v.validateSet({species:sp.name,item:'Sitrus Berry',ability:Object.values(sp.abilities)[0],nature:'Adamant',moves:[m],evs:{hp:1}},{});}
 const added=learn.map(([s,m])=>({species:s,move:m,legal:!moveSet(s,m)}));
 const banned=removed.map(([s,m])=>({species:s,move:m,illegal:!!moveSet(s,m)}));
 const exactRows=registrations.teams;let accepted=0;const fails=[];
 for(let i=0;i<exactRows.length;i++){
  const t=exactRows[i],xs=t.sets.map(({family,index})=>prior.species[family].sets[index]);
  const problem=v.validateTeam(xs.map(s=>({species:s.species,item:s.item,nature:s.nature,ability:s.ability,moves:[...s.moves],evs:{hp:1}})));
  if(problem)fails.push({index:i,event:t.event,problem:problem[0]});else accepted++;
 }
 return {officialHeldItems:officialItems.size,nativeAllowedHeldItems:nativeItems.size,itemsMissing:[...officialItems].filter(k=>!nativeItems.has(k)),itemsExtra:[...nativeItems].filter(k=>!officialItems.has(k)),
 officialRosterRows:official.pokemon.rows.length,mappedLegalRows:official.pokemon.rows.length-mismatch.length,uniqueNativeMappedIds:ids.size,rosterMismatches:mismatch,officialDexNumbers:num.size,nativeAdditionalDexNumbers:missingBaseNumbers,nativeAllowedFormCount:nativeForms.length,unmatchedLegalFormGroups:formGroups,extraBattleOnlyRegistrationAttempts:extraOnlyBattle,extraVariantEquivalence,
 // These are additional checkSpecies form labels, NOT claims of illegal official registrations.
 unmatchedNativeNonBattleForms:unmatchedLegalForms.filter(s=>!s.isMega&&!s.battleOnly).map(s=>s.name).sort(),
 learnedMoves:added,forbiddenMoves:banned,slashPresent:!v.checkMove({name:'Audit'},d.moves.get('Slash'),{}),
 acceptedPriorRegistrations:accepted,totalPriorRegistrations:exactRows.length,failedPriorRegistrations:fails};
}
const fixture=(species,ability,item,moves,nature='Modest',evs={hp:32,spa:32,spe:2})=>({species,ability,item,moves,nature,level:50,evs});
function bstart(ctx,lead,foe){
 const filler=[
 fixture('Rillaboom','Grassy Surge','Miracle Seed',['Wood Hammer','Protect']),
 fixture('Sneasler','Unburden','White Herb',['Dire Claw','Protect']),
 fixture('Dragonite','Inner Focus','Lum Berry',['Protect','Dragon Claw']),
 fixture('Kingambit','Defiant','Black Glasses',['Protect','Kowtow Cleave'])
 ];
 const four=xs=>[...xs,...filler.filter(m=>!xs.some(x=>id(x.species)===id(m.species)))].slice(0,4);
 const b=new ctx.sim.Battle({formatid:FORMAT,seed:[1,2,3,4],send(){},p1:{name:'Audit1',team:four(lead)},p2:{name:'Audit2',team:four(foe)}});
 assert(b.choose('p1','team 1234'));assert(b.choose('p2','team 1234'));return b;
}
function runtimeAudit(ctx){
 const {d,sim}=ctx,out={moveData:{},pp:{},timer:null,mechanics:{},megaForms:[]};
 for(const [k,v] of Object.entries(movesExpected)){const m=d.moves.get(k);out.moveData[k]={accuracy:m.accuracy,...(k==='rockslide'?{flinch:m.secondary?.volatileStatus==='flinch'?m.secondary.chance:null}:{}),expected:v};}
 const rt=d.formats.getRuleTable(d.formats.get(FORMAT));out.timer={native:rt.timer?.[0],pickedTeamSize:rt.pickedTeamSize,maxTeamSize:rt.maxTeamSize};
 let b=bstart(ctx,[fixture('Sylveon','Pixilate','Leftovers',['Wish','Hyper Voice','Protect']),fixture('Sinistcha','Hospitality','Sitrus Berry',['Strength Sap','Matcha Gotcha','Protect'])],[fixture('Primarina','Liquid Voice','Mystic Water',['Hyper Voice','Protect'])]);
 try{for(const k of ['wish','strengthsap']){const slot=b.p1.active.flatMap(m=>m.moveSlots).find(x=>x.id===k);out.pp[k]={dexBase:d.moves.get(k).pp,actual:slot.pp,max:slot.maxpp,official:8};}}finally{b.destroy();}
 // Native hooks, not estimates from external calculators.
 const hook={chainModify:x=>x,debug(){},add(){},boost(v){return v;}};
 const tox=d.abilities.get('Toxic Boost').onBasePower;
 out.mechanics.toxicBoost={poisonedPhysical:tox.call(hook,100,{status:'psn'},null,{category:'Physical'}),badlyPoisonedPhysical:tox.call(hook,100,{status:'tox'},null,{category:'Physical'}),healthyPhysical:tox.call(hook,100,{status:''},null,{category:'Physical'})??null,poisonedSpecial:tox.call(hook,100,{status:'psn'},null,{category:'Special'})??null};
 const stal=d.abilities.get('Stalwart').onModifyMove,move={flags:{},target:'normal'};stal.call(hook,move);out.mechanics.stalwartHook={tracksTarget:!!move.tracksTarget,bypassSubstitute:!!move.flags.bypasssub};
 // Native actual Stalwart isolates the substitution condition in a complete field.
 b=bstart(ctx,[fixture('Archaludon','Stalwart','Assault Vest',['Flash Cannon']),fixture('Primarina','Liquid Voice','Mystic Water',['Protect'])],[fixture('Sylveon','Pixilate','Leftovers',['Substitute','Protect']),fixture('Indeedee-F','Psychic Surge','Sitrus Berry',['Follow Me','Protect'])]);
 try{const a=b.p1.active[0],t=b.p2.active[0];t.addVolatile('substitute');const before=t.hp,subBefore=t.volatiles.substitute?.hp;
  b.actions.useMove('Flash Cannon',a,{target:t});out.mechanics.stalwartNative={before,after:t.hp,subBefore,subAfter:t.volatiles.substitute?.hp??null};
 }finally{b.destroy();}
 // Actual Flash Fire trigger -> Mega Heatran, and Water Compaction on an eligible water hit.
 b=bstart(ctx,[fixture('Heatran','Flash Fire','Heatranite',['Heat Wave','Protect']),fixture('Primarina','Liquid Voice','Mystic Water',['Aqua Jet','Protect'], 'Timid',{hp:32,spa:32,spe:2})],[fixture('Incineroar','Blaze','Sitrus Berry',['Flare Blitz','Protect']),fixture('Sylveon','Pixilate','Leftovers',['Protect'])]);
 try{const h=b.p1.active[0],partner=b.p1.active[1],foe=b.p2.active[0];b.actions.useMove('Flare Blitz',foe,{target:h});const before=!!h.volatiles.flashfire;
  const evolved=b.actions.runMegaEvo(h),after=!!h.volatiles.flashfire,ability=h.ability;
  const special=d.abilities.get('Flash Fire').condition.onModifySpA.call(hook,100,null,null,{type:'Fire'});
  b.actions.useMove('Aqua Jet',partner,{target:h});out.mechanics.flashFireMega={activeBefore:before,megaEvolved:!!evolved,form:h.species.name,ability,activeAfter:after,fireBoostHook:special,waterHitDefenseStage:h.boosts.def};
 }finally{b.destroy();}
 b=bstart(ctx,[fixture('Tatsugiri','Storm Drain','Tatsugirinite',['Muddy Water','Baton Pass','Rapid Spin','Protect'])],[fixture('Sylveon','Pixilate','Leftovers',['Protect'])]);
 try{const m=b.p1.active[0],before=m.boosts.spa,evolved=b.actions.runMegaEvo(m);out.mechanics.specialOrder={before,megaEvolved:!!evolved,form:m.species.name,ability:m.ability,spaAfter:m.boosts.spa};}finally{b.destroy();}
 // Numeric item modifiers are simulator evidence: developer interview does not state ratios.
 const choices=[['choiceband','onModifyAtk'],['choicespecs','onModifySpA'],['choicescarf','onModifySpe'],['assaultvest','onModifySpD']];
 out.mechanics.itemHooks=choices.map(([k,fn])=>{const i=d.items.get(k);return {item:i.name,modifier:i[fn].call(hook,100,{volatiles:{}}),choice:!!i.isChoice,hasDisableMove:typeof i.onDisableMove==='function'};});
 // Actual Choice lock and Vest menu checks, not just metadata.
 b=bstart(ctx,[fixture('Gholdengo','Good as Gold','Choice Specs',['Make It Rain','Shadow Ball','Protect']),fixture('Rillaboom','Grassy Surge','Assault Vest',['Wood Hammer','Protect'])],[fixture('Sylveon','Pixilate','Leftovers',['Protect']),fixture('Primarina','Liquid Voice','Mystic Water',['Protect'])]);
 try{
  const mon=b.p1.active[0],vest=b.p1.active[1];
  const vestRequest=vest.getMoveRequestData().moves.find(x=>x.id==='protect');
  assert(b.choose('p1','move 2 1, move 1 1'));assert(b.choose('p2','move 1, move 1'));
  // Actual request after a successfully used chosen move (or effect, native handles immunity).
  const lock=mon.volatiles.choicelock?.move||null,req=mon.getMoveRequestData().moves;
  out.mechanics.itemRequests={vestProtectDisabled:!!vestRequest?.disabled,choiceLock:lock,choiceOtherMoveDisabled:!!req.find(x=>x.id==='makeitrain')?.disabled};
 }finally{b.destroy();}
 // A narrow Adrenaline Orb/Unburden test, NOT validation of all Dec10 cartridge bug scenarios.
 b=bstart(ctx,[fixture('Sneasler','Unburden','Adrenaline Orb',['Dire Claw','Protect'],'Jolly',{hp:2,atk:32,spe:32})],[fixture('Incineroar','Intimidate','Sitrus Berry',['Fake Out','Protect'])]);
 try{const m=b.p1.active[0];out.mechanics.adrenalineOrbUnburden={item:m.item,boost:m.boosts.spe,unburdenVolatile:!!m.volatiles.unburden,speed:m.getStat('spe'),declaredBaseSpeed:m.storedStats.spe};}finally{b.destroy();}
 for(const name of ['Latias-Mega','Latios-Mega','Heatran-Mega','Tatsugiri-Mega','Tatsugiri-Droopy-Mega','Tatsugiri-Stretchy-Mega','Garchomp-Mega','Garchomp-Mega-Z']){const s=d.species.get(name);out.megaForms.push({name:s.name,stone:s.requiredItem,ability:s.abilities['0'],baseSpeed:s.baseStats.spe,stoneMapping:d.items.get(s.requiredItem).megaStone||null});}
 return out;
}
const priors=Object.values(prior.species).flatMap(x=>x.sets);
function gapWitness(ctx){
 const {d,v}=ctx;let total=0,valid=0;const bad=[];
 const base=s=>({species:s.species,item:s.item,ability:s.ability,nature:s.nature,moves:[...s.moves],evs:{hp:1}});
 for(const q of gaps.records){
  const exact=priors.filter(s=>id(s.species)===id(q.species));
  for(const [cat,rows] of Object.entries(q.gaps))for(const g of rows){
   if(g.status!=='single-field legal witness')continue;total++;const key={held_item:'item',ability:'ability',stat_alignment:'nature'}[cat];let ok=false;
   for(const s of exact){
    if(cat==='move'){for(let i=0;i<4;i++){const t=base(s);t.moves[i]=g.canonical;if(!v.validateSet(t,{})){ok=true;break;}}}
    else{const t=base(s);t[key]=g.canonical;ok=!v.validateSet(t,{});}
    if(ok)break;
   }
   if(ok)valid++;else bad.push({species:q.species,category:cat,label:g.sourceName});
  }
 }
 return {total,valid,bad};
}
function catalogCheck(ctx){
 const {d,sim}=ctx,b=new sim.Battle({formatid:FORMAT,seed:[1,2,3,4],send(){}}),out=[];
 function bounds(sp,ns,mult){const a=[];for(const nature of ns)for(let spe=0;spe<=32;spe++)a.push(b.modify(b.statModify(d.species.get(sp).baseStats,{nature,evs:{spe},level:50},'spe'),mult));return {min:Math.min(...a),max:Math.max(...a),speedPointEnvelope:[0,32]};}
 try{for(const r of Object.values(catalog.species))for(const f of r.facts){
  const c=f.conditional,k=f.id;let got=null;
  if(c.kind==='intrinsic-speed-item')got=bounds(c.form,['Brave','Serious','Timid'],c.multiplier);
  else if(c.kind==='intrinsic-speed-nature')got=Object.fromEntries(Object.keys(c.rangeByForm).map(sp=>[sp,bounds(sp,[f.label],1)]));
  else if(c.kind==='duration')got=c.conditions.map(x=>{const z=d.conditions.get(x.field),screen=['reflect','lightscreen','auroraveil'].includes(x.field);const call=a=>screen?z.durationCallback.call(b,null,{hasItem:n=>a&&n===k}):z.durationCallback.call(b,{hasItem:n=>a&&n===k});return {field:x.field,ordinary:call(false),ifItemActiveAtCreation:call(true)};});
  else if(c.kind==='move-property'){const m=d.moves.get(k);got={type:m.type,moveCategory:m.category,basePriority:m.priority,targetPattern:m.target,...(m.boosts?.spe!==undefined?{speedStageChangeIfApplied:m.boosts.spe}:{}),...(m.secondary?.boosts?.spe!==undefined?{speedStageSecondaryIfApplied:m.secondary.boosts.spe}:{}),...(m.selfSwitch?{switchEffect:true}:{}),...(m.weather?{weather:m.weather}:{}),...(m.terrain?{terrain:m.terrain}:{})};}
  else {const entity=f.field==='ability'?d.abilities.get(k):d.items.get(k);got=Object.fromEntries(Object.keys(entity).filter(x=>x.startsWith('on')&&typeof entity[x]==='function').sort().map(x=>[x,digest(String(entity[x]))]));}
  const expected=c.kind==='intrinsic-speed-item'?c.range:c.kind==='intrinsic-speed-nature'?c.rangeByForm:c.kind==='duration'?c.conditions:c.kind==='move-property'?Object.fromEntries(Object.entries(c).filter(([x])=>!['kind','condition'].includes(x))):null;
  out.push({species:r.species,label:f.label,kind:c.kind,digest:digest(JSON.stringify(got)),matchesFrozenProperties:expected===null?null:JSON.stringify(expected)===JSON.stringify(got)});
 }}finally{b.destroy();}
 return out;
}
function run(officialPath,old,newer){
 const official=JSON.parse(fs.readFileSync(officialPath)),roots=[loader(old,EXPECTED[0]),loader(newer,EXPECTED[1])],rows=[];
 for(const ctx of roots){
  const legality=legalAudit(ctx,official);console.log(ctx.rev.slice(0,7),'prior/legal',legality.acceptedPriorRegistrations,'roster',legality.mappedLegalRows);
  const mechanics=runtimeAudit(ctx);console.log(ctx.rev.slice(0,7),'mechanics done');
  const witness=gapWitness(ctx),facts=catalogCheck(ctx);
  rows.push({commit:ctx.rev,legality,mechanics,witness,facts});console.log(ctx.rev.slice(0,7),'witness',witness.valid,'facts',facts.length);
 }
 const [a,b]=rows,changedFacts=a.facts.filter((x,i)=>x.digest!==b.facts[i].digest).map(x=>({species:x.species,label:x.label}));
 return {schema:'kirlia.md.official-rule-audit.v1',sources:{regulation:'https://champions-news.pokemon-home.com/en/page/878.html',dec2:'https://champions-news.pokemon-home.com/en/page/882.html',dec10:'https://champions-news.pokemon-home.com/en/page/905.html',sep9:'https://champions-news.pokemon-home.com/en/page/817.html',interview:'https://www.4gamer.net/games/886/G088682/20261216055/',officialRoster:{url:official.pokemon.source,sha256:official.pokemon.sha256},officialItems:{url:official.items.source,sha256:official.items.sha256}},rows,
 catalogFactsCompared:a.facts.length,changedFacts,propertyMismatches:rows.flatMap(x=>x.facts.filter(f=>f.matchesFrozenProperties===false).map(f=>({commit:x.commit,species:f.species,label:f.label})))};
}
if(require.main===module){const [official,old,newer,dest]=process.argv.slice(2);if(!dest)throw Error('official input, old root, new root, output required');fs.writeFileSync(dest,JSON.stringify(run(official,old,newer),null,2)+'\n');}
module.exports={loader,legalAudit,runtimeAudit,gapWitness,catalogCheck,run};
