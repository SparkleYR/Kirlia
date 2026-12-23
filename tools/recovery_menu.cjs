'use strict';
// Standalone local arena only: native Revival Blessing uses a switch request
// to select a fainted teammate. The ordinary bridge handles real switches.
function revivalSlot(side,slot){
 return Boolean(side.activeRequest?.forceSwitch?.[slot]&&side.slotConditions?.[slot]?.revivalblessing);
}
function hasRevivalRequest(side){return Boolean(side.activeRequest?.forceSwitch?.some((_,slot)=>revivalSlot(side,slot)));}
function arenaLegal(owner,battle,index){
 const original=battle.sides[index];
 if(!hasRevivalRequest(original))return owner.legal(battle,index);
 if(battle.ended||original.activeRequest?.wait)return [];
 const request=original.activeRequest,pokemon=request.side.pokemon;
 const fainted=pokemon.map((mon,i)=>mon.condition.endsWith(' fnt')?'switch '+(i+1):null).filter(Boolean);
 const bench=pokemon.map((mon,i)=>!mon.active&&!mon.condition.endsWith(' fnt')?'switch '+(i+1):null).filter(Boolean);
 const slots=request.forceSwitch.map((needed,slot)=>!needed?['pass']:
  revivalSlot(original,slot)?[...fainted,'pass']:[...bench,'pass']);
 const candidates=slots.reduce((rows,options)=>rows.flatMap(row=>options.map(option=>[...row,option])),[[]]);
 const legal=[];
 // Native chooseSwitch for Revival Blessing clears the acting Pokemon's
 // switchFlag during pre-commit selection. clearChoice does not restore it;
 // an independent native snapshot per candidate prevents false all-pass rows.
 for(const command of new Set(candidates.map(parts=>parts.join(', ')))){
  const probe=owner.clone(battle),side=probe.sides[index];
  try{side.clearChoice();if(side.choose(command)&&side.isChoiceDone())legal.push(command);}
  finally{probe.destroy();}
 }
 if(!legal.length)throw Error('No legal local Revival Blessing choice for '+original.id);
 return legal;
}
function describeSwitch(side,slot,n){
 const p=side.activeRequest.side.pokemon[Number(n)-1];
 if(!p)throw Error('Native switch target missing from request');
 const name=p.ident.split(': ').slice(1).join(': ');
 return (revivalSlot(side,slot)?'Revive ':'Switch to ')+name+' (#'+n+', '+p.condition+')';
}
function describeTarget(pub,loc,ally){
 const target=pub.active[loc];
 const state=!target?' (empty; native may retarget or fail)':/^0(?:\/| |$)/.test(target.hp)?' (fainted; native may retarget or fail)':'';
 return ' → '+(ally?'ally ':'foe ')+loc.slice(2).toUpperCase()+' '+(target?.species||'slot')+state;
}
module.exports={arenaLegal,hasRevivalRequest,revivalSlot,describeSwitch,describeTarget};
