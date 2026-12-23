'use strict';
const F=require('../features.cjs'),{value}=require('../../../src/python/kirlia/simulator/live-model.cjs');
const pilotT=require('../checkpoints/teacher.json'),pilotS=require('../checkpoints/student.json');
const EXTRA=('act_max_damage act_mean_best act_koroll act_first_koroll act_first_hpdamage safe_ko priority_finish vulnerable_slow doomed_ordinary fragile_priority_ready partner_double_finish attacks_spread pressure_advantage opposing_immunity_bait bench_resists bench_entry_hp reserve_offense reserve_can_clean survivor_matchup best_unique_resource low_health_wincon room_sunset_value speed_uncertainty defensive_shield_turn concentration_risk insurance_switch').split(' ');
const names=[...F.NAMES,...EXTRA];
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
const cap=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const max=xs=>xs.length?Math.max(...xs):0,stage=n=>n>=0?(2+n)/2:2/(2-n);
const immun={levitate:'Ground',flashfire:'Fire',wellbakedbody:'Fire',waterabsorb:'Water',stormdrain:'Water',dryskin:'Water',eartheater:'Ground',sapsipper:'Grass',voltabsorb:'Electric',motordrive:'Electric',lightningrod:'Electric'};
function extraOwn(side,native){
 return {...native,mons:native.mons.map((m,i)=>({...m,stats:{...side.pokemon[i].storedStats},maxhp:side.pokemon[i].maxhp}))};
}
function decorate(dex,m){
 if(m.unknown)return {...m,can:[],speedLo:0,speedHi:0};
 const sp=dex.species.get(m.species),base=sp.baseStats,stats=m.stats||Object.fromEntries(['atk','spa','def','spd','spe'].map(k=>[k,base[k]+32]));
 const speed=m.speed??stats.spe,ground=!m.types.includes('Flying')&&m.ability!=='levitate'&&m.item!=='airballoon';
 const can=m.moves.filter(q=>q.pp!==0).map(q=>dex.moves.get(q.id)).filter(v=>v.exists&&v.category!=='Status');
 if(!m.full&&m.moves.length<4){for(const type of m.types)if(!can.some(v=>v.type===type)){
   // An uncertain same-type attack is a threat prior, not a known legal enemy move.
   can.push({id:'unknown-stab',category:stats.atk>=stats.spa?'Physical':'Special',target:'normal',type,basePower:70,priority:0,accuracy:90,flags:{},proxy:true});
 }}
 return {...m,stats,ground,can,maxhp:m.maxhp||base.hp+88,speedLo:speed*(m.full?1:.88),speedHi:speed*(m.full?1:1.15)};
}
function speed(m,side,f,ve){
 const w=f.weather?.id,n=stage(m.stages.spe||0)*(side.tailwind?2:1)*(m.status==='par'?.5:1)*(m.item==='choicescarf'?1.5:1)*
   (({raindance:'swiftswim',sunnyday:'chlorophyll',sandstorm:'sandrush',snow:'slushrush'})[w]&&m.ability===({raindance:'swiftswim',sunnyday:'chlorophyll',sandstorm:'sandrush',snow:'slushrush'})[w]?2:1);
 return (ve==='slow'?m.speedLo:ve==='fast'?m.speedHi:(m.speedHi+m.speedLo)/2)*n;
}
function options(dex,m,o,mi,oi,sides,field,priorityBlock,spread){
 if(m.unknown||o.unknown)return [];
 const f=field,w=f.weather?.id,terrain=f.terrain?.id,side=sides[mi],other=sides[oi];
 function faster(k){const d=speed(m,side,f,k)-speed(o,other,f,k==='slow'?'fast':k==='fast'?'slow':'mid');return d===0?.5:Number(f.room?d<0:d>0);}
 const before=mean(['slow','mid','fast'].map(faster));
 const speedBand=(m.speedLo!==m.speedHi||o.speedLo!==o.speedHi)&&faster('slow')!==faster('fast');
 return m.can.map(v=>{
  let type=v.type,power=v.basePower||55,priority=v.priority||0,atkStat=v.overrideOffensiveStat||(v.category==='Physical'?'atk':'spa'),defStat=v.overrideDefensiveStat||(v.category==='Physical'?'def':'spd');
  if(m.ability==='aerilate'&&type==='Normal'){type='Flying';power*=1.2;}
  if(m.ability==='liquidvoice'&&v.flags.sound)type='Water';
  if(['eruption','dragonenergy','waterspout'].includes(v.id))power=150*m.hp;
  if(v.id==='facade'&&m.status)power*=2;
  if(v.id==='grassyglide'&&terrain==='grassyterrain'&&m.ground)priority=1;
  if(v.id==='fakeout'&&!m.fresh)power=0;
  let typeEff=dex.getImmunity(type,o.types)&&immun[o.ability]!==type?2**dex.getEffectiveness(type,o.types):0;
  if(priority>0&&(priorityBlock||terrain==='psychicterrain'&&o.ground))typeEff=0;
  let att=(m.stats[atkStat]||m.stats.atk)*stage(o.ability==='unaware'?0:m.stages[atkStat]||0);
  let def=(o.stats[defStat]||o.stats.def)*stage(m.ability==='unaware'?0:o.stages[defStat]||0);
  if(atkStat==='atk'&&(m.item==='choiceband'||m.ability==='guts'&&m.status))att*=1.5;
  if(atkStat==='spa'&&m.item==='choicespecs')att*=1.5;
  if(defStat==='spd'&&(o.item==='assaultvest'||w==='sandstorm'&&o.types.includes('Rock')))def*=1.5;
  if(defStat==='def'&&w==='snow'&&o.types.includes('Ice'))def*=1.5;
  let mult=(m.types.includes(type)?(m.ability==='adaptability'?2:1.5):1)*(m.item==='lifeorb'?1.3:1);
  if(m.status==='brn'&&v.category==='Physical'&&m.ability!=='guts'&&v.id!=='facade')mult*=.5;
  if((w==='raindance'&&type==='Water')||(w==='sunnyday'&&type==='Fire'))mult*=1.5;
  if((w==='raindance'&&type==='Fire')||(w==='sunnyday'&&type==='Water'))mult*=.5;
  if(m.ground&&({grassyterrain:'Grass',electricterrain:'Electric',psychicterrain:'Psychic'})[terrain]===type)mult*=1.3;
  if(terrain==='mistyterrain'&&o.ground&&type==='Dragon')mult*=.5;
  if(typeEff>=2&&o.item==='shucaberry'&&type==='Ground')mult*=.5;
  if(o.ability==='multiscale'&&o.hp>=.999)mult*=.5;
  const screen=v.category==='Physical'?other.screens[0]:other.screens[1];if((screen||other.screens[2])&&m.ability!=='infiltrator')mult*=2/3;
  const isSpread=['allAdjacent','allAdjacentFoes'].includes(v.target);if(isSpread&&spread>1)mult*=.75;
  const accuracy=v.accuracy===true?1:(v.accuracy||100)/100;
  const frac=cap(((22*power*att/Math.max(1,def))/50+2)*typeEff*mult*.925/o.maxhp,0,2)*Number(power>0);
  // A rough transition around the 85–100% roll band, not an exact KO probability.
  const ko=cap((frac/Math.max(.015,o.hp)-.88)/.24)*accuracy;
  return {frac:frac*accuracy,ko,first:priority>0?1:priority<0?0:before,pr:priority>0,spread:isSpread,band:speedBand};
 });
}
function extra(dex,a,b,f){
 const sides=[a,b].map(s=>({...s,alive:s.mons.filter(m=>m.alive).map(m=>decorate(dex,m))}));
 const ac=sides.map(s=>s.alive.filter(m=>m.active&&!m.commanding)),bench=sides.map(s=>s.alive.filter(m=>!m.active));
 const q=new Map(),get=(m,o,i)=>{let mqs=q.get(m);if(!mqs){mqs=new Map();q.set(m,mqs);}if(!mqs.has(o))mqs.set(o,options(dex,m,o,i,1-i,sides,f,ac[1-i].some(x=>['armortail','dazzling','queenlymajesty'].includes(x.ability)),ac[1-i].length));return mqs.get(o);};
 function sideScore(i){
 const ours=ac[i],en=ac[1-i],res=bench[i],foeAll=sides[1-i].alive.filter(o=>!o.unknown);
 const best=(m,o,k,ix=i)=>max(get(m,o,ix).map(k)),incoming=(m)=>max(en.map(o=>best(o,m,z=>z.frac,1-i)));
 const raw=m=>max(en.map(o=>best(m,o,z=>z.frac))),th=m=>max(en.map(o=>best(o,m,z=>z.ko*z.first,1-i)));
 const ko=o=>max(ours.map(m=>best(m,o,z=>z.ko))),early=m=>max(en.map(o=>best(m,o,z=>z.ko*z.first)));
 const late=m=>max(foeAll.map(o=>best(m,o,z=>Math.min(z.frac,o.hp)*(.65+.35*z.first))));
 return [
  max(ours.map(raw)),mean(ours.map(raw)),mean(en.map(ko)),mean(ours.map(early)),
  mean(ours.map(m=>max(en.map(o=>best(m,o,z=>Math.min(z.frac,o.hp)*z.first))))),
  mean(ours.map(m=>early(m)*(1-th(m)))),mean(en.map(o=>max(ours.map(m=>best(m,o,z=>z.pr?z.ko:0))))),
  mean(ours.map(th)),mean(ours.map(m=>th(m)*(1-early(m)))),
  mean(ours.map(m=>(1-m.hp)*max(en.map(o=>best(m,o,z=>z.pr?z.ko:0))))),
  mean(en.map(o=>cap(ours.reduce((s,m)=>s+best(m,o,z=>z.frac*z.first),0)/Math.max(.03,o.hp)-1,-1,1))),
  mean(ours.map(m=>max(en.map(o=>best(m,o,z=>z.spread?z.frac:0))))),
  mean(ours.map(m=>raw(m)-incoming(m))),
  mean(ours.map(m=>en.length&&en.every(o=>best(m,o,z=>z.frac)<.10)?1:0)),
  max(res.filter(m=>!m.unknown).map(m=>cap(1-incoming(m)))),mean(res.filter(m=>!m.unknown).map(m=>cap(m.hp-incoming(m),-1,1))),
  mean(res.map(m=>late(m))),max(res.map(m=>late(m)*m.hp)),mean(sides[i].alive.map(m=>late(m)*m.hp)),
  max(sides[i].alive.map(m=>late(m)*m.hp)),mean(ours.map(m=>late(m)*(1-m.hp)*th(m))),
  f.room?.remaining?.[0]===1?mean(ours.map(m=>m.unknown?0:cap((speed(m,sides[i],f,'mid')-120)/100,-1,1))):0,
  mean(ours.map(m=>max(en.map(o=>best(m,o,z=>z.band?z.frac:0))))),
  mean(ours.map(m=>th(m)*(!m.stall&&m.moves.some(q=>['protect','detect'].includes(q.id)&&q.pp!==0)?1:0))),
  mean(ours.map(m=>cap(en.reduce((s,o)=>s+best(o,m,z=>z.frac*z.first,1-i),0)/Math.max(m.hp,.04)-1,-1,1))),
  max(ours.map(m=>th(m)*max(res.filter(x=>!x.unknown).map(x=>cap(x.hp-incoming(x))))))
 ];
 }
 const x=sideScore(0),y=sideScore(1);if(x.length!==EXTRA.length)throw Error('bad expanded schema');return x.map((v,i)=>v-y[i]);
}
function teacher(b,i=0){if(b.ended||![0,1].includes(i))throw Error('Nonterminal selected four only');const a=extraOwn(b.sides[i],F.nativeFour(b.sides[i])),c=extraOwn(b.sides[1-i],F.nativeFour(b.sides[1-i])),f=F.nativeField(b);return [...F.vector(b.dex,a,c,f),...extra(b.dex,a,c,f)];}
function ownView(side){return extraOwn(side,F.declassifyOwn(side));}
function student(dex,lines,own,registration,seat){const v=F.publicView(dex,lines,own,registration,seat);return [...F.studentVector(dex,v),...extra(dex,v.ours,v.foes,v.field)];}
function encode(b,prefix,teams){
 const t=teacher(b),s=[],u=[],old=[];for(let i=0;i<2;i++){try{const x=student(b.dex,prefix,ownView(b.sides[i]),teams[i],i);s.push(x);old.push(F.score(pilotS,x.slice(0,F.NAMES.length)));}
 catch(e){if(!String(e.message).startsWith('Unresolved public')&&!String(e.message).startsWith('Cannot represent opposing'))throw e;s.push(null);old.push(null);u.push([i,e.message]);}}
 return {turn:b.turn,teacher:t,student:s,unsupported:u,value:value(b,{own:true,opponent:true}),pilot_teacher:F.score(pilotT,t.slice(0,F.NAMES.length)),pilot_student:old};
}
function predict(m,x){if(m?.schema!=='kirlia-v2-value/1'||!['teacher','student'].includes(m.view)||!Array.isArray(m.names)||m.names.join('|')!==names.join('|')||!Array.isArray(m.weights)||m.weights.length!==names.length||!Array.isArray(x)||x.length!==names.length||!x.every(Number.isFinite)||!m.weights.every(Number.isFinite)||!Number.isFinite(m.bias))throw Error('Wrong expanded model');
 return 1/(1+Math.exp(-cap(x.reduce((z,v,i)=>z+v*m.weights[i],m.bias),-40,40)));}
function scoreTeacher(model,b,i=0){if(model.view!=='teacher')throw Error('Teacher weights required');return predict(model,teacher(b,i));}
function scoreStudent(model,dex,lines,own,registration,i){if(model.view!=='student')throw Error('Public weights required');return predict(model,student(dex,lines,own,registration,i));}
module.exports={names,extra,teacher,student,ownView,encode,predict,scoreTeacher,scoreStudent};
