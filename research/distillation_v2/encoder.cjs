'use strict';
// Intentionally isolated offline research feature API. No opposing Side,
// hidden world, simulator seed, winner, or teacher label is accepted.
const {normalize,reduce}=require('../../tools/recovery_projection.cjs');
const {board}=require('../../tools/offline_arena.cjs');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const N=['anchor_exact','anchor_slots','attack','guard','switch','heal','setup','speed_control','redirection','team_support','pass','mega',
 'power','hit_damage','first_damage','target_finish','first_finish','priority_finish','weak_priority','weak_slow_attack','weak_guard','weak_switch',
 'immunity_waste','empty_target','fakeout_waste','ally_damage','spread_damage','recoil_hp_cost','pp_scarcity','guard_risk','guard_repeat','switch_pressure_gain','switch_health',
 'actor_hp','target_hp','own_before','uncertain_speed','opposing_threat','exposure_after','fakeout_support','coordinated_finish','focus_overkill','double_guard','double_switch','guard_attack','setup_cover',
 'speed_when_behind','reserve_when_ahead','switch_when_behind','damage_when_behind','last_piece_guard','target_revealed_attacks','target_item_known','target_ability_known','protect_ally_pressure'];
const guards=new Set(['protect','detect','spikyshield','kingsshield','banefulbunker','silktrap','burningbulwark','endure']);
const redirects=new Set(['followme','ragepowder']);const setup=new Set(['swordsdance','calmmind','nastyplot','dragondance','quiverdance','irondefense','bulkup','shellsmash','bellydrum','curse','coil','workup']);
const speedCtl=new Set(['tailwind','trickroom','icywind','electroweb','bulldoze','thunderwave','scaryface','rocktomb']);const support=new Set(['helpinghand','wideguard','quickguard','coaching','haze','reflect','lightscreen','auroraveil','taunt','encore','safeguard',...redirects]);
const immune={levitate:'Ground',flashfire:'Fire',wellbakedbody:'Fire',waterabsorb:'Water',stormdrain:'Water',dryskin:'Water',eartheater:'Ground',sapsipper:'Grass',voltabsorb:'Electric',motordrive:'Electric',lightningrod:'Electric'};
const fast={raindance:'swiftswim',sunnyday:'chlorophyll',snow:'slushrush',sandstorm:'sandrush'};
const clip=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mean=x=>x.reduce((a,b)=>a+b,0)/Math.max(x.length,1),max=x=>x.length?Math.max(...x):0;
const stage=n=>n>=0?(2+n)/2:2/(2-n);
function declassifyOwn(side){
 if(side?.requestState!=='move'||!side.activeRequest||!Array.isArray(side.pokemon)||side.pokemon.length!==4)throw Error('Own chosen four move menu required');
 const pokemon=side.pokemon.map(m=>({species:m.species.id,baseSpecies:id(m.species.baseSpecies),types:[...m.types,...(m.addedType?[m.addedType]:[])],hp:m.hp/m.maxhp,maxhp:m.maxhp,alive:!m.fainted&&m.hp>0,status:m.status,ability:m.ability,item:m.item,boosts:{...m.boosts},storedStats:{...m.storedStats},moves:m.moveSlots.map(q=>({id:q.id,pp:q.pp,maxpp:q.maxpp})),commanding:!!m.volatiles.commanding,fresh:m.activeMoveActions===0,stall:!!m.volatiles.stall,active:!!m.isActive,level:m.level}));
 return {pokemon,active_slots:side.active.map(m=>m?side.pokemon.indexOf(m):null),active_moves:side.activeRequest.active.map(a=>a?.moves?.map(m=>({id:m.id,pp:m.pp,maxpp:m.maxpp,disabled:!!m.disabled,target:m.target}))??null),request_state:'move'};
}
function knownMon(m){return {...m,species:id(m.species),ability:m.ability===null?null:id(m.ability),item:m.item===null?null:id(m.item),types:[...m.types],boosts:m.boosts??{},hp:clip(Number(m.hp)),own:true};}
function state(dex,ctx){
 if(!ctx||![0,1].includes(ctx.seat)||!Array.isArray(ctx.public_prefix)||ctx.public_prefix.some(l=>typeof l!=='string'||/^\|(split|win|tie)\|/.test(l)||l==='|tie')||ctx.own?.request_state!=='move'||ctx.own_registration?.length!==6||ctx.own?.pokemon?.length!==4||ctx.own.active_slots?.length!==2||ctx.own.active_moves?.length!==2)throw Error('Unusable public move context');
 const norm=normalize(ctx.public_prefix),view=reduce(dex,norm.lines,ctx.seat,ctx.own_registration);
 if(norm.issues.length||view.issues.length)throw Error('Unsupported public identity or timer: '+[...norm.issues,...view.issues].join('; '));
 const other='p'+(2-ctx.seat),pub=board(ctx.public_prefix),records=view.records[other];
 const own=ctx.own.pokemon.map(knownMon),slots=ctx.own.active_slots.map(k=>k==null?null:own[k]),foe=[];
 for(const x of ['a','b']){
  const b=pub.active[other+x];if(!b||/^0(?:\/| |$)/.test(b.hp)){foe.push(null);continue;}
  const sp=id(b.species),r=records[sp];if(!r||r.fainted||!r.active)throw Error('Ambiguous public target slot');
  const s=dex.species.get(sp);if(!s.exists)throw Error('Unrecognized public species');
  foe.push({species:sp,types:[...s.types],hp:clip(r.hp),maxhp:s.baseStats.hp+91,alive:true,status:r.status,ability:r.ability===undefined?null:r.ability,item:r.item===undefined?null:r.item,boosts:r.boosts??{},storedStats:Object.fromEntries(['atk','def','spa','spd','spe'].map(k=>[k,s.baseStats[k]+36])),moves:r.moves.map(v=>({id:v,pp:null,maxpp:null})),commanding:view.pairs[other]?.partner===r,fresh:r.entry===view.turn&&!r.used,stall:r.guardTurn===view.turn-1&&r.guardChain>0,own:false});
 }
 if(!foe.some(m=>m?.alive&&!m.commanding))throw Error('No verified target');
 return {own,slots,foe,view,ctx,remainingFoe:4-Object.values(records).filter(r=>r.fainted).length};
}
function part(b,dex,p,k){
 const s=p.split(' '),m=b.slots[k],slot=k===0?'A':'B';
 if(s[0]==='pass'&&s.length===1)return {kind:'pass',actor:m,slot,key:['pass',k,id(m?.species)]};
 if(s[0]==='switch'&&s.length===2&&/^\d+$/.test(s[1])){
  const target=b.own[+s[1]-1];if(!target?.alive||target.active||b.slots.includes(target))throw Error('Unknown native switch semantics');
  return {kind:'switch',actor:m,slot,replacement:target,key:['switch',k,id(m?.species),id(target.species)]};
 }
 if(s[0]!=='move'||!/^\d+$/.test(s[1])||!m?.alive||m.commanding)throw Error('Unknown native move semantics');
 const req=b.ctx.own.active_moves[k]?.[+s[1]-1],move=dex.moves.get(req?.id);
 if(!move.exists||req.disabled)throw Error('Native move ID or disabled semantics mismatch');
 let loc=0,mega='';
 for(const token of s.slice(2)){if(/^-?[12]$/.test(token)&&!loc)loc=+token;else if(/^(mega|megax|megay)$/.test(token)&&!mega)mega=token;else throw Error('Unknown native action modifier');}
 const target=loc>0?b.foe[loc-1]:loc<0?b.slots[-loc-1]:null;
 return {kind:'move',actor:m,slot,req,move,target,loc,mega,key:['move',k,m.species,move.id,loc,mega]};
}
function semantics(b,dex,c){
 const split=String(c).split(', ');if(split.length!==2)throw Error('Expected exact two-slot command');
 const parts=split.map((p,i)=>part(b,dex,p,i));
 return {command:c,parts,key:JSON.stringify(parts.map(p=>p.key))};
}
function speed(m,b,side){
 const base=m.storedStats.spe,weather=b.view.field.weather?.id,mod=stage(m.boosts.spe||0)*(m.status==='par'?.5:1)*(m.item==='choicescarf'?1.5:1)*(m.ability===fast[weather]?2:1)*(b.view.sides[side].tailwind?2:1);
 if(m.own)return [base*mod,base*mod,base*mod];const hi=(m.item===null?1.5:1);
 return [base*.83*mod,base*mod,base*1.17*mod*hi];
}
const alive=m=>m?.alive&&!m.commanding,foeSide=(m)=>m.own?'own':'opponent',ground=m=>!m.types.includes('Flying')&&m.ability!=='levitate'&&m.item!=='airballoon';
function typeOf(m,v){let type=v.type;if(type==='Normal'&&m.ability==='aerilate')type='Flying';if(v.flags?.sound&&m.ability==='liquidvoice')type='Water';return type;}
function priority(m,v,b){return (v.id==='grassyglide'&&b.view.field.terrain?.id==='grassyterrain'&&ground(m))?1:(v.priority||0);}
function blocked(m,o,v,b){return priority(m,v,b)>0&&(ground(o)&&b.view.field.terrain?.id==='psychicterrain'||(o.own?b.slots:b.foe).some(p=>alive(p)&&['armortail','dazzling','queenlymajesty'].includes(p.ability)));}
function damage(dex,b,m,v,o,spread){
 if(!alive(o)||!m?.alive||v.category==='Status')return {d:0,ko:0,first:0,u:0,immune:0};
 const type=typeOf(m,v),weather=b.view.field.weather?.id,terrain=b.view.field.terrain?.id,prio=priority(m,v,b);
 const edge=dex.getImmunity(type,o.types)&&immune[o.ability]!==type&&!blocked(m,o,v,b)?2**dex.getEffectiveness(type,o.types):0;
 let bp=v.basePower||50;if(['eruption','waterspout','dragonenergy'].includes(v.id))bp=150*m.hp;
 if(v.id==='fakeout'&&!m.fresh)bp=0;
 const off=v.overrideOffensiveStat||(v.category==='Physical'?'atk':'spa'),def=v.overrideDefensiveStat||(v.category==='Physical'?'def':'spd');
 let a=(m.storedStats[off]||m.storedStats.atk)*stage(o.ability==='unaware'?0:(m.boosts[off]||0)),d=(o.storedStats[def]||o.storedStats.def)*stage(m.ability==='unaware'?0:(o.boosts[def]||0));
 if(off==='atk'&&(m.item==='choiceband'||m.ability==='guts'&&m.status))a*=1.5;
 if(off==='spa'&&m.item==='choicespecs')a*=1.5;if(def==='spd'&&(o.item==='assaultvest'||weather==='sandstorm'&&o.types.includes('Rock')))d*=1.5;
 if(def==='def'&&weather==='snow'&&o.types.includes('Ice'))d*=1.5;
 let mul=m.types.includes(type)?1.5:1;if(m.ability==='aerilate'&&v.type==='Normal')mul*=1.2;
 if(m.item==='lifeorb')mul*=1.3;
 if(off==='atk'&&m.status==='brn'&&m.ability!=='guts')mul*=.5;
 if(weather==='sunnyday'&&type==='Fire'||weather==='raindance'&&type==='Water')mul*=1.5;
 if(weather==='sunnyday'&&type==='Water'||weather==='raindance'&&type==='Fire')mul*=.5;
 if(ground(m)&&({grassyterrain:'Grass',electricterrain:'Electric',psychicterrain:'Psychic'})[terrain]===type)mul*=1.3;
 if(o.ability==='multiscale'&&o.hp>.99)mul*=.5;
 const opp=b.view.sides[foeSide(o)];
 if((opp.auroraveil||v.category==='Physical'&&opp.reflect||v.category==='Special'&&opp.lightscreen)&&m.ability!=='infiltrator')mul*=.667;
 if(spread)mul*=.75;const acc=v.accuracy===true?1:(v.accuracy||100)/100,
  frac=clip((22*bp*a/Math.max(1,d)/50+2)*edge*mul*.925/o.maxhp,0,2)*Number(bp>0),
  hp=Math.max(.01,o.hp),ko=clip((frac/hp-.85)/.3)*acc;
 const ms=speed(m,b,foeSide(m)),os=speed(o,b,foeSide(o)),room=!!b.view.field.trickroom;
 const before=[0,1,2].map(k=>{const diff=ms[k]-os[2-k];return diff===0?.5:Number(room?diff<0:diff>0);});
 return {d:frac*acc,ko,first:prio>0&&!blocked(m,o,v,b)?1:prio<0?0:mean(before),u:Math.max(...before)-Math.min(...before),immune:edge===0?1:0};
}
function threat(dex,b,m){
 if(!m?.alive)return 0;
 return clip(max(b.foe.filter(alive).map(o=>{
  const vs=o.moves.map(v=>dex.moves.get(v.id)).filter(v=>v.exists&&v.category!=='Status');
  if(o.moves.length<4)o.types.forEach(type=>vs.push({id:'public-stab-prior',type,basePower:80,category:o.storedStats.atk>=o.storedStats.spa?'Physical':'Special',priority:0}));
  return max(vs.map(v=>damage(dex,b,o,v,m,false).d));
 })),0,2);
}
function summary(dex,b,p,cache){
 const m=p.actor,low=m?.alive&&m.hp<.4,t=cache.get(m)||0;
 let x={pass:Number(p.kind==='pass'),actor_hp:m?.hp||0,opposing_threat:t,...(p.kind==='switch'?{switch:1,weak_switch:Number(low),switch_pressure_gain:t-(cache.get(p.replacement)||0),switch_health:p.replacement.hp,exposure_after:cache.get(p.replacement)||0}:{})};
 const hits=[0,0],kos=[0,0],first=[0,0];
 if(p.kind!=='move')return {x,hits,kos,first};
 const v=p.move,attack=v.category!=='Status',guard=guards.has(v.id),prio=priority(m,v,b),spread=['allAdjacentFoes','allAdjacent','all'].includes(v.target);
 x={...x,attack:Number(attack),guard:Number(guard),heal:Number(!!v.heal),setup:Number(setup.has(v.id)),speed_control:Number(speedCtl.has(v.id)),redirection:Number(redirects.has(v.id)),team_support:Number(support.has(v.id)),
  mega:Number(!!p.mega),power:attack?(v.basePower||50)/100:0,weak_guard:Number(low&&guard),guard_risk:guard?clip(t/Math.max(.06,m.hp),0,3):0,guard_repeat:Number(guard&&m.stall),
  fakeout_waste:Number(v.id==='fakeout'&&!m.fresh),pp_scarcity:attack?1-(p.req.pp||0)/Math.max(1,p.req.maxpp||1):0,exposure_after:guard?0:t,empty_target:attack&&p.loc!==0&&!alive(p.target)?1:0};
 if(!attack)return {x,hits,kos,first};
 let targets=spread?b.foe.map((o,k)=>[o,k]).filter(([o])=>alive(o)):p.loc>0&&alive(p.target)?[[p.target,p.loc-1]]:[];
 if(p.loc===0&&!spread&&['normal','adjacentFoe','randomNormal','any'].includes(v.target)&&b.foe.filter(alive).length===1){const k=b.foe.findIndex(alive);targets=[[b.foe[k],k]];}
 for(const [o,k] of targets){const z=damage(dex,b,m,v,o,spread&&targets.length>1);hits[k]=z.d;kos[k]=z.ko;first[k]=z.first;const h=z.d*Number(o.hp>0);
  x.hit_damage=(x.hit_damage||0)+Math.min(o.hp,h);x.first_damage=(x.first_damage||0)+Math.min(o.hp,h)*z.first;x.target_finish=(x.target_finish||0)+z.ko;
  x.first_finish=(x.first_finish||0)+z.ko*z.first;x.priority_finish=(x.priority_finish||0)+(prio>0?z.ko:0);x.weak_priority=(x.weak_priority||0)+(low&&prio>0?z.ko:0);
  x.weak_slow_attack=(x.weak_slow_attack||0)+(low&&prio<=0?(1-z.first)*clip(t/Math.max(m.hp,.01),0,1):0);
  x.immunity_waste=(x.immunity_waste||0)+z.immune;x.target_hp=(x.target_hp||0)+o.hp;x.own_before=(x.own_before||0)+z.first;
  x.uncertain_speed=(x.uncertain_speed||0)+z.u;x.target_revealed_attacks=(x.target_revealed_attacks||0)+o.moves.length/4;
  x.target_item_known=(x.target_item_known||0)+Number(o.item!==null);x.target_ability_known=(x.target_ability_known||0)+Number(o.ability!==null);
 }
 if(spread)x.spread_damage=x.hit_damage||0;
 if(p.loc<0&&alive(p.target))x.ally_damage=damage(dex,b,m,v,p.target,false).d;
 if(v.target==='allAdjacent')for(const o of b.slots)if(o!==m&&alive(o))x.ally_damage=(x.ally_damage||0)+damage(dex,b,m,v,o,true).d;
 if(v.recoil)x.recoil_hp_cost=clip((x.hit_damage||0)*v.recoil[0]/v.recoil[1]/Math.max(.01,m.hp),0,2);
 return {x,hits,kos,first};
}
function encodeContext(dex,ctx,legal,incumbent){
 if(!Array.isArray(legal)||!legal.length||new Set(legal).size!==legal.length||!legal.includes(incumbent))throw Error('Authoritative legal mask or incumbent missing');
 const b=state(dex,ctx),rows=legal.map(c=>semantics(b,dex,c)),anchor=rows.find(r=>r.command===incumbent),byKey=new Set(rows.map(r=>r.key));
 if(byKey.size!==rows.length)throw Error('Ambiguous semantic native alias');
 const cache=new Map(b.own.map(m=>[m,threat(dex,b,m)])),diff=b.own.filter(m=>m.alive).length-b.remainingFoe;
 return {names:N,commands:rows.map(r=>r.command),keys:rows.map(r=>r.key),x:rows.map(r=>{
  const ss=r.parts.map(p=>summary(dex,b,p,cache)),out={};
  for(const {x} of ss)for(const [k,v] of Object.entries(x))out[k]=(out[k]||0)+Number(v);
  const parts=r.parts,guard=out.guard||0,att=out.attack||0,sw=out.switch||0,hit=ss[0].hits.map((x,i)=>x+ss[1].hits[i]);
  Object.assign(out,{anchor_exact:Number(r.command===incumbent),anchor_slots:parts.reduce((n,p,i)=>n+Number(JSON.stringify(p.key)===JSON.stringify(anchor.parts[i].key)),0)/2,
    fakeout_support:Number(parts.some(p=>p.move?.id==='fakeout'&&p.actor.fresh)&&parts.some(p=>p.move&&p.move.id!=='fakeout'&&(p.move.category!=='Status'||setup.has(p.move.id)||speedCtl.has(p.move.id)))),
    coordinated_finish:hit.reduce((z,h,k)=>{const hp=b.foe[k]?.hp||0;return z+Number(hp>0&&ss.every(s=>s.hits[k]>0&&s.hits[k]<hp)&&h>=hp);},0),
    focus_overkill:hit.reduce((z,h,k)=>z+(ss.every(s=>s.hits[k]>0)?Math.max(0,h-(b.foe[k]?.hp||0))*Number(ss.some(s=>s.hits[k]>=(b.foe[k]?.hp||0))):0),0),
    double_guard:Number(guard===2),double_switch:Number(sw===2),guard_attack:Number(guard>0&&att>0),setup_cover:Number((out.setup||out.speed_control)&&(guard||out.redirection)),
    speed_when_behind:Math.max(0,-diff)*(out.speed_control||0),reserve_when_ahead:Math.max(0,diff)*(sw+guard),switch_when_behind:Math.max(0,-diff)*sw,
    damage_when_behind:Math.max(0,-diff)*(out.hit_damage||0),last_piece_guard:Number(b.own.filter(m=>m.alive).length===1&&guard>0),
    protect_ally_pressure:guard?max(parts.filter(p=>!guards.has(p.move?.id)).map(p=>cache.get(p.actor)||0)):0});
  const v=N.map(k=>out[k]||0);if(!v.every(Number.isFinite))throw Error('Nonfinite public feature');return v;
 })};
}
module.exports={N,declassifyOwn,encodeContext,semantics,state};
