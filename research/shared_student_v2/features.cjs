'use strict';
const {N:baseNames,state,semantics,encodeContext}=require('../distillation_v2/encoder.cjs');
const {slateFromEncoded}=require('../shared_slate_v2/slate.cjs');
const extraNames=['guard_foe_chip','guard_own_chip','guard_foe_recovery','guard_own_recovery','guard_foe_clock_expiry','guard_own_clock_expiry','guard_partner_finish','guard_no_partner','repeat_foe_chip','repeat_no_progress','pressure_in_endgame','preserve_last_reserve','priority_execution_window','switch_hp_gain','safe_switch_by_threat','focused_threat_reduction','low_hp_nonattack','speed_control_slow_threat','scant_foes_overkill','scant_foes_ally_damage','endgame_healing','setup_foe_pressure','setup_foe_clock_expiry','guard_no_new_info'];
const names=[...baseNames,...extraNames], sum=a=>a.reduce((x,y)=>x+y,0), avg=a=>sum(a)/Math.max(1,a.length), guardIds=new Set(['protect','detect','spikyshield','kingsshield','banefulbunker','silktrap','burningbulwark','endure']);
function chip(m){return m?.status==='brn'?1/16:['tox','psn'].includes(m?.status)?1/8:0;}
function heal(m){return m?.item==='leftovers'?1/16:0;}
function oneTurn(side){return ['reflect','lightscreen','auroraveil','tailwind'].some(k=>side[k]?.remaining?.[1]===1);}
function preparation(dex,ctx,legal,anchor){
 const all=encodeContext(dex,ctx,legal,anchor),slate=slateFromEncoded(all,anchor),b=state(dex,ctx),living=z=>z?.alive&&!z.commanding;
 if(slate.commands[0]!==anchor||slate.commands.length<1||slate.commands.length>6||new Set(slate.commands).size!==slate.commands.length)throw Error('Invalid common public slate');
 const own=b.slots.filter(living),foe=b.foe.filter(living),bench=b.own.filter(m=>living(m)&&!m.active),late=Number(b.remainingFoe<=2||b.own.filter(living).length<=2),fc=avg(foe.map(chip)),fh=avg(foe.map(heal)),enemyClock=Number(oneTurn(b.view.sides.opponent)),ownClock=Number(oneTurn(b.view.sides.own)),index=new Map(all.commands.map((c,j)=>[c,j]));
 const vectors=slate.commands.map(c=>{
   const i=index.get(c);if(i===undefined)throw Error('Nonlegal public slate command');
   const x=all.x[i],v=Object.fromEntries(baseNames.map((k,j)=>[k,x[j]])),parts=semantics(b,dex,c).parts;
   const gs=parts.filter(p=>guardIds.has(p.move?.id)),guards=gs.length,reps=gs.filter(p=>p.actor.stall).length,sc=parts.filter(p=>p.kind==='switch');
   // Inputs describe the *relative* opportunity cost of a joint command, not
   // fixed penalties. A guarding ally might buy a valuable tick, merely let an
   // opposing item heal, or cover a partner that actually threatens a finish.
   const interaction={
    guard_foe_chip: guards*fc*8,
    guard_own_chip: sum(gs.map(p=>chip(p.actor)))*8,
    guard_foe_recovery: guards*fh*16,
    guard_own_recovery: sum(gs.map(p=>heal(p.actor)))*16,
    guard_foe_clock_expiry: guards*enemyClock,
    guard_own_clock_expiry: guards*ownClock,
    guard_partner_finish: guards*v.first_finish,
    guard_no_partner: guards*Number(own.length===1),
    repeat_foe_chip: reps*fc*8,
    repeat_no_progress: reps*Number(fc===0&&!enemyClock&&v.attack===0),
    pressure_in_endgame: late*v.hit_damage,
    preserve_last_reserve: Number(bench.length===1)*(v.switch_pressure_gain+v.weak_guard),
    priority_execution_window: v.weak_priority*(1+v.uncertain_speed),
    switch_hp_gain: sum(sc.map(p=>p.replacement.hp-(p.actor?.hp??0))),
    safe_switch_by_threat: v.switch_pressure_gain*(1+v.weak_switch),
    focused_threat_reduction: v.first_finish*Math.min(1,v.opposing_threat),
    low_hp_nonattack: sum(parts.map(p=>Number(living(p.actor)&&p.actor.hp<=.25&&(p.kind==='switch'||p.move?.category==='Status')))),
    speed_control_slow_threat: v.speed_control*v.opposing_threat,
    scant_foes_overkill: Number(foe.length===1)*v.focus_overkill,
    scant_foes_ally_damage: Number(foe.length===1)*v.ally_damage,
    endgame_healing: late*v.heal,
    setup_foe_pressure: v.setup*v.opposing_threat,
    setup_foe_clock_expiry: v.setup*enemyClock,
    guard_no_new_info: guards*Number(b.remainingFoe<=2&&foe.every(m=>m.moves.length>=3)),
   };
   const f=extraNames.map(n=>interaction[n]);
   if(!f.every(Number.isFinite))throw Error('Nonfinite public interaction');
   return x.concat(f);
 });
 const base=vectors[0];return {commands:slate.commands,keys:slate.keys,x:vectors.map(a=>a.map((v,j)=>v-base[j])),legal_count:legal.length};
}
// Exact teacher-side public representation. Does not read Battle, other Side,
// unrevealed opponent, switch choices, turn winner, or PRNG.
function makePublicContext(s,reg,seat,lines){
 if(![0,1].includes(seat)||s.id!=='p'+(seat+1)||s.requestState!=='move'||!s.activeRequest||!Array.isArray(lines))throw Error('Public own context unavailable');
 const own={pokemon:s.pokemon.map(m=>({species:m.species.id,baseSpecies:m.baseSpecies.id,types:[...m.getTypes()],hp:m.hp/m.maxhp,maxhp:m.maxhp,alive:!m.fainted&&m.hp>0,status:m.status,ability:m.ability,item:m.item,boosts:{...m.boosts},storedStats:{...m.storedStats},moves:m.moveSlots.map(d=>({id:d.id,pp:d.pp,maxpp:d.maxpp})),commanding:!!m.volatiles.commanding,fresh:m.activeMoveActions===0,stall:!!m.volatiles.stall,level:m.level,active:!!m.isActive})),active_slots:s.active.map(m=>m?s.pokemon.indexOf(m):null),active_moves:s.activeRequest.active.map(a=>a?.moves?.map(m=>({id:m.id,pp:m.pp,maxpp:m.maxpp,disabled:!!m.disabled,target:m.target}))??null),request_state:'move'};
 return {seat,public_prefix:lines,own_registration:reg,own};
}
module.exports={preparation,makePublicContext,names};
