'use strict';
// Exact fixed scripted replacement policy, NOT a new preview or strategy
// engine. Forced request raw menu + known own species/HP + spectator foes.
const T1=require('../meta_detached_t1/project.cjs'),{ownRequest,menu}=require('../meta_independent_next/raw-menu.cjs'),{boardState,policyBoard}=require('../meta_ui_next/annotations.cjs');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function choose(owner,frame){
 const {seat,ownRegistration}=frame,dex=owner.sim.Dex.mod('champions'),lines=T1.previewPrefix(frame.publicPrefix),req=ownRequest(frame.ownRequest,seat),legal=menu(req);
 if(!req.forceSwitch||req.active||!legal.length)throw Error('Detached forced own request required');
 const {pub,swallowed}=boardState(owner,lines,ownRegistration,seat),board=policyBoard(pub,swallowed),foe='p'+(2-seat),family=s=>id(dex.species.get(s).baseSpecies),source=new Map(ownRegistration.map(m=>[family(m.species),m]));
 const alive=x=>x&&!/^0(?:\/| |$)/.test(x.hp),edge=(type,species)=>{const sp=dex.species.get(species);return sp.exists&&dex.getImmunity(type,sp)?2**dex.getEffectiveness(type,sp):0;};
 const scorePart=p=>{
  if(p==='pass')return -100;const [kind,k]=p.split(' ');if(kind!=='switch')throw Error('unexpected forced raw choice');
  const r=req.side.pokemon[+k-1],display=dex.species.get(r.details.split(',')[0]),src=source.get(family(display.id));if(!src)throw Error('unproved own replacement identity');
  const registered=dex.species.get(src.species),s=display.id===id(registered.baseSpecies)?registered:display;
  const hp=r.condition==='0 fnt'?0:+r.condition.split('/')[0],max=r.condition==='0 fnt'?T1.stat(s,src,dex.natures.get(src.nature),'hp'):+r.condition.split('/')[1].split(' ')[0];
  if(!Number.isFinite(hp)||!Number.isFinite(max)||hp<0||max<=0)throw Error('unknown replacement HP');
  let v=2+hp/max*.25;
  for(const f of ['a','b'].map(k=>board.active[foe+k]).filter(alive)){const off=dex.species.get(f.species).types||[];v-=.18*Math.max(0,...off.map(t=>edge(t,s.id)));}
  return v;
 };
 let best=null,bestScore=-Infinity;for(const command of legal){const v=command.split(', ').reduce((n,p)=>n+scorePart(p),0);if(v>bestScore){bestScore=v;best=command;}}
 return best;
}
module.exports={choose};
