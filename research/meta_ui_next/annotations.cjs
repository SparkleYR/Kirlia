'use strict';
const A=require('../../tools/offline_arena.cjs'),{normalize,reduce}=require('../../tools/recovery_projection.cjs'),{reserveSupport,compactText}=require('../reserve_support/support.cjs');
function boardState(owner,lines,registration,seat=0){
 const dex=owner.sim.Dex.mod('champions'),pub=A.board(lines),n=normalize(lines),view=reduce(dex,n.lines,seat,registration),swallowed={};
 if(!n.issues.length&&!view.issues.length)for(const side of ['p1','p2']){
  const pair=view.pairs[side];if(!pair)continue;
  for(const slot of [side+'a',side+'b']){
   const rec=view.records[side]?.[n.raw[slot]?.species];
   if(rec===pair.partner)swallowed[slot]=dex.species.get(pair.host.species).name;
  }
 }
 return {pub,swallowed};
}
function compactReserve(dex,lines){
 const r=reserveSupport({dex,publicLines:lines,seat:0}),text=compactText(r),name=x=>dex.species.get(x).name;
 // Do not present all possible species as simultaneously brought. The union
 // is only the number of unseen picks from this mechanical support list.
 const candidates=r.status==='possible'&&r.missing?Array.from(new Set(r.possible.flat())).map(name):[];
 return {status:r.status,text,missing:r.missing,confirmed:r.confirmed.map(name),candidates};
}
function visibleBoard(pub,swallowed,phase){
 if(phase==='teampreview')return {preview:true,own:pub.six.p1.map(name=>({name})),foe:pub.six.p2.map(name=>({name}))};
 function rows(side){return ['a','b'].map(x=>{
  const slot=side+x,p=pub.active[slot];return p?{name:p.species,hp:p.hp==='0 fnt'?'fainted':p.hp,detail:swallowed[slot]?'Inside '+swallowed[slot]+' · no separate action or target':null}:null;
 }).filter(Boolean);}
 return {own:rows('p1'),foe:rows('p2')};
}
function policyBoard(pub,swallowed){
 const b={...pub,active:{...pub.active}};
 for(const slot of Object.keys(swallowed))delete b.active[slot];
 return b;
}
function consoleBoard(pub,swallowed){
 const b={...pub,active:{...pub.active}};
 for(const [slot,host] of Object.entries(swallowed))if(b.active[slot])b.active[slot]={...b.active[slot],species:b.active[slot].species+' (inside '+host+'; not a separate hit target)'};
 return b;
}
module.exports={boardState,compactReserve,visibleBoard,policyBoard,consoleBoard};
