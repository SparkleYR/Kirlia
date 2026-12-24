'use strict';
const {mapNativeSwitches}=require('./map.cjs'),{packet:locked}=require('../outer_replacement/controller.cjs');
const {publicLines}=require('../../tools/offline_arena.cjs'),{buildSample}=require('../../tools/recovery_projection.cjs');
// Preserve the frozen research controller, including ordering of all preexisting impossibility/uncertainty gates.
function repairedPacket(b,i,ownTeam,revision,legal,stock){
 const ret=locked(b,i,ownTeam,revision,legal,stock);
 if(ret.reason!=='incomplete native slot map')return ret;
 const s=b.sides[i],l=mapNativeSwitches(s,legal);if(!l)return ret;
 const lines=publicLines(b),r=buildSample({b:{dex:b.dex,sides:i?[null,s]:[s,null]},i,ownTeam,revision,lines});
 if(!r.sample||r.unsupported||!legal.includes(stock))return ret;
 const encode=m=>({species:m.species.id,item:m.item,ability:m.ability,nature:m.set.nature,evs:{...m.set.evs},moves:m.moveSlots.map(q=>q.id),move_pp:Object.fromEntries(m.moveSlots.map(q=>[q.id,q.pp]))});
 r.sample.scenario.own=s.active.map(encode);
 return {ctx:{public_prefix:lines,seat:i,own_registration:ownTeam},sample:r.sample,force:[...s.activeRequest.forceSwitch],candidates:l,anchor:legal.indexOf(stock)};
}
module.exports={repairedPacket};
