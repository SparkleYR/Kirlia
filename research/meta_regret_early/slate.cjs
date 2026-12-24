'use strict';
// Public nomination only. The candidate ordering is NOT a recommendation,
// a winning line, or a new heuristic evaluation. Each root must still clear
// complete paired native policy-regret evidence across all worlds/policies.
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const guard=new Set(['protect','detect','kingsshield','spikyshield','banefulbunker','silktrap','burningbulwark','obstruct']);
const control=new Set(['tailwind','trickroom','icywind','electroweb','stringshot','bulldoze','rocktomb','thunderwave','glare','quash']);
function hp(s){const v=/^(\d+)\/(\d+)/.exec(s||'');return v?+v[1]/+v[2]:null;}
function part(raw,slot,ownRequest,dex){
 const [k,n,...opt]=raw.split(' ');if(k!=='move')return {kind:k,raw,slot,move:null,loc:null};
 const move=dex.moves.get(ownRequest.active?.[slot]?.moves?.[+n-1]?.id);
 if(!move.exists)throw Error('Own move absent from public request');
 return {kind:k,raw,slot,move:move.id,loc:+(opt.find(x=>/^-?[12]$/.test(x))||0),priority:move.priority,damage:move.category!=='Status',guard:guard.has(move.id),control:control.has(move.id)};
}
function slate({dex,ownRequest,ownLegal,publicBoard,field,seat,actor,independent,ownEntry=[],ownGrounded=[]}){
 if(![0,1].includes(seat)||ownRequest?.side?.id!=='p'+(seat+1)||!Array.isArray(ownLegal)||!Array.isArray(independent?.rankedMapped))throw Error('public raw slate context required');
 if(!actor?.chosen||actor.status!=='computed'||!ownLegal.includes(actor.chosen))return {complete:false,reason:'no computed actor anchor',choices:[]};
 if(independent.status!=='computed'||!independent.rankedMapped.length||independent.rankedMapped[0].command!==independent.chosen)return {complete:false,reason:'independent completed grid unavailable',choices:[{command:actor.chosen,source:'actor anchor'}]};
 const choices=[{command:actor.chosen,source:'actor anchor'}],want=new Set(ownLegal),ranked=independent.rankedMapped.filter(r=>want.has(r.command)&&Number.isFinite(r.score));
 const next=ranked.find(r=>r.command!==actor.chosen);if(next)choices.push({command:next.command,source:'first distinct corrected independent fully scored row'});
 const own='p'+(seat+1),foe='p'+(2-seat),base=actor.chosen.split(', '),parse=c=>c.split(', ').map((x,j)=>part(x,j,ownRequest,dex)),excluded=new Set(choices.map(x=>x.command));
 const anchor=parse(actor.chosen),allClasses=choices.flatMap(row=>parse(row.command)),haveControl=allClasses.some(x=>x.control),haveGuard=allClasses.some(x=>x.guard||x.kind==='switch');
 // Input field contains only publicly reconstructed terrain/room/side state.
 const terrain=typeof field?.terrain==='string'?field.terrain:field?.terrain?.id,ourSpeedControl=!!field?.tailwind||!!field?.trickroom;
 const options=[];
 for(const c of ownLegal){
  if(excluded.has(c))continue;
  const p=c.split(', '),changed=p.flatMap((x,i)=>x!==base[i]?[i]:[]);if(changed.length!==1)continue;
  const j=changed[0],alt=part(p[j],j,ownRequest,dex),old=anchor[j],myHp=hp(publicBoard.active[own+'ab'[j]]?.hp),targetHp=alt.loc>0?hp(publicBoard.active[foe+'ab'[alt.loc-1]]?.hp):null;
  const priority=q=>['fakeout','firstimpression'].includes(q.move)&&ownEntry[j]!==0?false:q.priority>0||q.move==='grassyglide'&&terrain==='grassyterrain'&&ownGrounded[j]===true;
  const effectivePriority=priority(alt),prevPriority=priority(old);
  let lane=6,detail='different exact-target or action alternative',urgency=0;
  // Only a nomination: a move may fail, be blocked or not KO. Public
  // priority and low visible HP create a distinct plan to test, not a proof.
  if(myHp!==null&&myHp<=.25&&targetHp!==null&&targetHp<=.35&&alt.damage&&effectivePriority&&!prevPriority){
   lane=0;detail='low-HP priority allocation probe';urgency=1-targetHp;
  }else if(!haveControl&&!ourSpeedControl&&alt.control&&!old.control){
   lane=1;detail='speed-control plan probe';
  }else if(myHp!==null&&myHp<=.45&&(alt.guard||alt.kind==='switch')&&!old.guard&&old.kind!=='switch'){
   lane=2;detail='low-HP preservation probe';urgency=1-myHp;
  }else if(!haveGuard&&(alt.guard||alt.kind==='switch')&&!old.guard&&old.kind!=='switch'){
   lane=3;detail='defensive position probe';
  }else if(!prevPriority&&effectivePriority&&alt.damage&&targetHp!==null){
   lane=4;detail='priority plan probe';urgency=1-targetHp;
  }else if(alt.control&&!old.control){
   lane=5;detail='alternate speed-control plan probe';
  }else if(old.move===alt.move&&old.loc!==alt.loc&&alt.loc>0&&alt.damage&&targetHp!==null){
   urgency=1-targetHp;
  }else continue;
  options.push({command:c,lane,urgency,detail});
 }
 const pick=options.sort((a,b)=>a.lane-b.lane||b.urgency-a.urgency||a.command.localeCompare(b.command))[0];
 if(pick)choices.push({command:pick.command,source:pick.detail});
 else {const fallback=ranked.find(r=>!excluded.has(r.command));if(fallback)choices.push({command:fallback.command,source:'next distinct fully scored row'});}
 if(choices.length>3||new Set(choices.map(r=>r.command)).size!==choices.length||choices.some(r=>!want.has(r.command)))throw Error('non-exact common slate');
 return {complete:choices.length>=2,reason:choices.length>=2?'public nomination slate':'no distinct candidate',choices};
}
module.exports={slate,part};
