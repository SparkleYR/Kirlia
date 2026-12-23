'use strict';
// Outcome research for completed offline simulations. The student encoder accepts
// a declassified view, not a Battle, opposing Side, log future, seed or RNG.
const {normalize,reduce}=require('../../tools/recovery_projection.cjs');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const num=x=>Number.isFinite(x)?x:0;
const clip=(x,k)=>Math.max(-k,Math.min(k,x));
const mean=a=>a.reduce((x,y)=>x+y,0)/Math.max(a.length,1);
const rng=(state)=>state?state.remaining??[1,1]:[0,0];
const guards=new Set(['protect','detect','silktrap','spikyshield','kingsshield','banefulbunker']);
const useful=new Set(['leftovers','sitrusberry','focussash','shucaberry','lifeorb','choiceband','choicespecs','choicescarf','assaultvest','clearamulet','whiteherb','rockyhelmet']);
const fast={raindance:'swiftswim',sunnyday:'chlorophyll',snow:'slushrush',sandstorm:'sandrush'};
const NAMES=('alive hp hp_active low_active critical_bench hp_top2 status_slow status_attack status_sleep poison offensive_boost defense_boost effective_speed_boost substitute tailwind screens room_speed field_speed weather_types terrain_priority low_hp_priority usable_guard stalled_guard fresh_fakeout active_damage_pp bench_damage_pp pp_empty_attack revealed_attacks active_items usable_recovery mega_remaining known_backline best_coverage threat_low_target best_priority_edge life_speed slow_foe_finish critical_pressure attacking_slots endgame_hp endgame_alive backline_offense backline_cover bench_speed bench_health_matchup').split(' ');
function nativeMon(m) {
 return {species:m.species.id,types:m.terastallized&&m.terastallized!=='Stellar'?[m.terastallized]:[...m.types,...(m.addedType?[m.addedType]:[])],ability:m.ability,item:m.item,alive:!m.fainted&&m.hp>0,
  hp:m.hp/m.maxhp,status:m.status,active:!!m.isActive,stages:{...m.boosts},speed:m.storedStats.spe,
  moves:m.moveSlots.map(x=>({id:x.id,pp:x.pp,maxpp:x.maxpp})),stall:!!m.volatiles.stall,
  sub:!!m.volatiles.substitute,commanding:!!m.volatiles.commanding,fresh:m.activeMoveActions===0,full:true};
}
function timer(x) {return x&&{id:x.id,remaining:[x.duration||1,x.duration||1]};}
function nativeFour(side) {
 if(side.pokemon.length!==4)throw Error('Expected selected four before encoding');
 return {mons:side.pokemon.map(nativeMon),megaUsed:side.pokemon.some(m=>m.species.isMega),
  tailwind:timer(side.sideConditions.tailwind),screens:['reflect','lightscreen','auroraveil'].map(x=>timer(side.sideConditions[x]))};
}
function nativeField(b){return {weather:timer(b.field.weatherState),terrain:timer(b.field.terrainState),room:timer(b.field.pseudoWeather.trickroom)};}
function teacherVector(b,seat=0){
 if(b.ended||![0,1].includes(seat))throw Error('Nonterminal chosen-four board only');
 return vector(b.dex,nativeFour(b.sides[seat]),nativeFour(b.sides[1-seat]),nativeField(b));
}
function declassifyOwn(side){return {mons:side.pokemon.map(nativeMon),megaUsed:side.pokemon.some(m=>m.species.isMega)};}
function publicView(dex,publicPrefix,own,registration,seat){
 if(![0,1].includes(seat)||own.mons.length!==4)throw Error('Expected controlling seat and known four');
 if(publicPrefix.some(l=>/^\|(win|tie|split)\|/.test(l)||l==='|tie'))throw Error('Student needs spectator prefix only');
 const norm=normalize(publicPrefix),view=reduce(dex,norm.lines,seat,registration),other=seat?'p1':'p2';
 if(norm.issues.length||view.issues.length)throw Error('Unresolved public identity/field: '+[...norm.issues,...view.issues].join(';'));
 const seen=Object.values(view.records[other]),known=seen.map(m=>({
  species:m.species,types:dex.species.get(m.species).types,ability:m.ability??null,item:m.item??null,hp:m.hp,
  alive:!m.fainted&&m.hp>0,status:m.status,active:!!m.active,stages:m.boosts??{},speed:null,
  moves:m.moves.map(x=>({id:x,pp:null,maxpp:null})),sub:!!m.volatiles?.substitute,commanding:view.pairs[other]?.partner===m,
  stall:m.guardTurn===view.turn-1&&m.guardChain>0,fresh:m.entry===view.turn&&!m.used,full:false}));
 if(known.length>4)throw Error('Cannot represent opposing public four');
 // Unknown occupants are anonymous, not selected from the preview or hidden registration.
 while(known.length<4)known.push({alive:true,hp:1,unknown:true,active:false,stages:{},moves:[],types:[]});
 const timed=(o,x)=>({...o,tailwind:x.tailwind,screens:['reflect','lightscreen','auroraveil'].map(k=>x[k])});
 return {ours:timed(own,view.sides.own),foes:timed({mons:known,megaUsed:view.foeMega},view.sides.opponent),
  field:{weather:view.field.weather,terrain:view.field.terrain,room:view.field.trickroom}};
}
function studentVector(dex,view){return vector(dex,view.ours,view.foes,view.field);}
function sideVector(dex,s,foe,f){
 const a=s.mons.filter(m=>m.alive),act=a.filter(m=>m.active&&!m.commanding),bench=a.filter(m=>!m.active),op=foe.mons.filter(m=>m.alive&&m.active&&!m.commanding);
 const room=num(mean(rng(f.room))),w=f.weather?.id,t=f.terrain?.id,ww=Math.min(3,mean(rng(f.weather)))/3,tt=Math.min(3,mean(rng(f.terrain)))/3;
 const sum=(ms,p)=>ms.reduce((z,m)=>z+Number(p(m)||0),0);
 const mv=m=>m.moves.map(q=>({...q,move:dex.moves.get(q.id)})).filter(q=>q.move.exists);
 const atk=m=>mv(m).filter(q=>q.move.category!=='Status');
 const has=(m,k)=>m.moves.some(q=>q.id===k&&q.pp!==0);const pr=(m,q)=>(q.move.priority>0&&q.id!=='fakeout'||q.id==='grassyglide'&&t==='grassyterrain')&&(t!=='psychicterrain');
 const speed=m=>{const n=m.stages.spe||0,b=n>=0?(2+n)/2:2/(2-n);
  const base=m.speed??(m.species?dex.species.get(m.species).baseStats.spe+55:130);return base*b*(m.item==='choicescarf'?1.5:1)*(m.status==='par'?.5:1)*(w&&m.ability===fast[w]?2:1);};
 const edge=(m,q,o)=>{if(!o.types.length)return 0;let type=q.move.type;
  if(type==='Normal'&&m.ability==='aerilate')type='Flying';
  if(q.move.flags.sound&&m.ability==='liquidvoice')type='Water';
  const immunities={levitate:'Ground',flashfire:'Fire',waterabsorb:'Water',stormdrain:'Water',sapsipper:'Grass',voltabsorb:'Electric',lightningrod:'Electric'};
  const x=dex.getImmunity(type,o.types)&&immunities[o.ability]!==type?2**dex.getEffectiveness(type,o.types):0;
  return Math.min(3,x*(q.move.basePower||60)/100*(m.types.includes(type)?1.5:1));};
 const best=(m,o,onlyPr=false)=>Math.max(0,...atk(m).filter(q=>q.pp!==0&&(!onlyPr||pr(m,q))).map(q=>edge(m,q,o)));
 const faster=(m,o)=>{const d=speed(m)*(s.tailwind?2:1)-speed(o)*(foe.tailwind?2:1);return room?d<0:d>0;};
 const h=a.map(m=>m.hp).sort((x,y)=>y-x),late=Math.min(a.length,foe.mons.filter(m=>m.alive).length)<=2;
 return [
  a.length,sum(a,m=>m.hp),sum(act,m=>m.hp),sum(act,m=>m.hp<.33),sum(bench,m=>m.hp<.25),h.slice(0,2).reduce((x,y)=>x+y,0),
  sum(a,m=>m.status==='par'),sum(a,m=>m.status==='brn'),sum(a,m=>['slp','frz'].includes(m.status)),sum(a,m=>['psn','tox'].includes(m.status)),
  sum(act,m=>(m.stages.atk||0)+(m.stages.spa||0)),sum(act,m=>(m.stages.def||0)+(m.stages.spd||0)),sum(act,m=>(m.stages.spe||0)*(room?-1:1)),
  sum(act,m=>m.sub),mean(rng(s.tailwind))*(room?-1:1),s.screens.reduce((z,x)=>z+mean(rng(x)),0)/5,
  Math.min(room,3)/3*sum(act,m=>clip((150-speed(m))/80,2)),ww*sum(act,m=>w&&m.ability===fast[w]),
  ww*sum(act,m=>m.types.includes(({sunnyday:'Fire',raindance:'Water',snow:'Ice',sandstorm:'Rock'})[w])),
  tt*sum(act,m=>t==='grassyterrain'&&has(m,'grassyglide')),sum(act,m=>m.hp<.35&&atk(m).some(q=>pr(m,q)&&q.pp!==0)),
  sum(act,m=>!m.stall&&m.moves.some(q=>guards.has(q.id)&&q.pp!==0)),sum(act,m=>m.stall),sum(act,m=>m.fresh&&has(m,'fakeout')),
  ...[act,bench].map(group=>sum(group,m=>atk(m).reduce((z,q)=>z+(q.maxpp? q.pp/q.maxpp:0),0)/4)),
  sum(a,m=>atk(m).filter(q=>q.pp===0).length),sum(act,m=>atk(m).length)/4,
  sum(a,m=>useful.has(m.item)),sum(a,m=>mv(m).some(q=>q.move.heal&&q.pp!==0)),Number(!s.megaUsed&&a.some(m=>m.item&&dex.items.get(m.item).megaStone)),bench.filter(m=>!m.unknown).length,
  mean(act.map(m=>Math.max(0,...op.map(o=>best(m,o))))),sum(op,o=>o.hp<.25&&act.some(m=>best(m,o)>.7)),
  sum(op,o=>Math.max(0,...act.map(m=>best(m,o,true)))*(1-o.hp)),
  mean(act.map(m=>m.hp*clip((speed(m)-135)/100,2)*(room?-1:1))),
  sum(op,o=>o.hp<.35&&act.some(m=>best(m,o)>.8&&faster(m,o))),
  sum(act,m=>m.hp<.3&&op.some(o=>best(o,m)>.9)),act.length,late?sum(a,m=>m.hp):0,late?a.length:0,
  mean(bench.map(m=>Math.max(0,...op.map(o=>best(m,o))))),
  sum(op,o=>bench.some(m=>m.types.length&&best(o,m)<.85&&atk(o).length>0)),
  mean(bench.filter(m=>!m.unknown).map(m=>clip((speed(m)-135)/100,2)*(room?-1:1))),
  mean(bench.map(m=>m.hp*Math.max(0,...foe.mons.filter(o=>o.alive&&!o.unknown).map(o=>best(m,o)))))
 ];
}
function vector(dex,ours,foes,field){const x=sideVector(dex,ours,foes,field),y=sideVector(dex,foes,ours,field);
 if(x.length!==NAMES.length||x.some(v=>!Number.isFinite(v))||y.some(v=>!Number.isFinite(v)))throw Error('Invalid features');
 return x.map((v,i)=>v-y[i]);
}
function score(model,x){if(model.schema!=='kirlia-v2-value/1'||model.names.join('|')!==NAMES.join('|')||x.length!==NAMES.length||!x.every(Number.isFinite)||!Array.isArray(model.weights)||model.weights.length!==x.length||!model.weights.every(Number.isFinite)||!Number.isFinite(model.bias)||!['teacher','student'].includes(model.view))throw Error('Incompatible evaluator');
 const z=x.reduce((v,a,i)=>v+a*model.weights[i],model.bias);
 return 1/(1+Math.exp(-clip(z,60)));
}
module.exports={NAMES,nativeFour,nativeField,teacherVector,declassifyOwn,publicView,studentVector,score,vector};
module.exports.scoreTeacher=(model,simulation,seat)=>{
 if(model.view!=='teacher')throw Error('Oracle scope requires teacher weights');
 return score(model,teacherVector(simulation,seat));
};
module.exports.scoreStudent=(model,dex,publicOnly)=>{
 if(model.view!=='student')throw Error('Public scope requires student weights');
 return score(model,studentVector(dex,publicOnly));
};
