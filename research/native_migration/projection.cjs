'use strict';
// Migration-only damage display. Calls the same version's native target
// selector as the actual rollout. A swallowed Pokemon is never a damage row.
// Clones every calculation, preserving the running board and PRNG.
const {CANDIDATE}=require('./runtime.cjs');
function damage(owner,board,side,slot,targetSlot,id,roll=0){
 if(owner.runtime.revision!==CANDIDATE)throw Error('Migration projection requires the exact separate 7aa runtime');
 const w=owner.clone(board);
 try{
  const a=w.sides[side].active[slot],t=w.sides[1-side].active[targetSlot];
  if(!a||!t||a.fainted||t.fainted||a.volatiles.commanding||t.volatiles.commanding)return null;
  let move=w.dex.getActiveMove(id);w.setActiveMove(move,a,t);
  w.singleEvent('ModifyType',move,null,a,t,move,move);
  w.singleEvent('ModifyMove',move,null,a,t,move,move);
  move=w.runEvent('ModifyType',a,t,move,move);move=w.runEvent('ModifyMove',a,t,move,move);
  if(!move||move.category==='Status')return null;
  if(!['normal','any','adjacentFoe','allAdjacentFoes','allAdjacent','randomNormal'].includes(move.target))return null;
  const targets=a.getMoveTargets(move,t).targets;
  if(!targets.includes(t))return null;
  move.spreadHit=targets.length>1&&!move.smartTarget;
  const tryMove=w.singleEvent('TryMove',move,null,a,t,move)&&w.runEvent('TryMove',a,t,move);
  const hit=tryMove&&w.actions.hitStepInvulnerabilityEvent([t],a,move)[0]&&w.runEvent('TryHit',t,a,move)&&w.actions.hitStepTryImmunity([t],a,move)[0];
  move.willCrit=move.willCrit===true;
  w.randomizer=base=>Math.floor(base*(100-roll)/100);
  const amount=hit?Number(w.actions.getDamage(a,t,move,true))||0:0;
  return {amount,percent:amount/t.maxhp,type:move.type,spread:!!move.spreadHit,eligibleTargets:targets.map(x=>({side:x.side.n,slot:x.position,species:x.species.id}))};
 }finally{w.destroy();}
}
module.exports={damage};
