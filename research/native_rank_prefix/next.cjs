'use strict';
// Exact same ranked policy and native checks; only skip rejected/irrelevant
// Cartesian joint choices when a higher-ranked generated legal move is proven.
const {owner,rankPairs}=require('../../tools/strategy_eval.cjs');
const {nativeLegal}=require('../../tools/practice_progress_policy.cjs');
const {ruleCmd}=require('../../tools/offline_arena.cjs');
const {privateWorldBoard}=require('../../tools/recovery_actions.cjs');
const active=m=>!!m&&m.hp>0&&!m.fainted&&!m.volatiles.commanding;
function direct(b,i,cmd){
 const s=b.sides[i];
 return cmd.split(', ').every(p=>{const loc=/^move \d+ (-?[12])(?: |$)/.exec(p);return !loc||active((+loc[1]>0?s.foe:s).active[Math.abs(+loc[1])-1]);});
}
function slotOptions(probe,i){
 const s=probe.sides[i],q=s.activeRequest;
 if(s.requestState!=='move'||q.forceSwitch||q.teamPreview||q.wait)return null;
 const bench=q.side.pokemon.map((p,j)=>!p.active&&!p.condition.endsWith(' fnt')?'switch '+(j+1):null).filter(Boolean);
 return s.active.map((m,slot)=>{
  if(!m||m.fainted||m.volatiles.commanding)return new Set(['pass']);
  const a=q.active[slot],options=[];
  for(const [j,v] of a.moves.entries()){
   if(v.disabled)continue;
   const locs=probe.actions.targetTypeChoices(v.target)?[-2,-1,1,2].filter(k=>probe.validTargetLoc(k,m,v.target)):[0];
   const changes=['',...(a.canMegaEvo?[' mega']:[]),...(a.canMegaEvoX?[' megax']:[]),...(a.canMegaEvoY?[' megay']:[])];
   for(const loc of locs)for(const change of changes)options.push('move '+(j+1)+(loc?' '+loc:'')+change);
  }
  if(!a.trapped)options.push(...bench);
  return new Set(options);
 });
}
function slowNext(b,i,style,check=()=>{}){
 check();if(!b.sides[i].requestState)return null;
 const l=nativeLegal(b,i);if(l.length===1)return l[0];
 if(b.sides[i].requestState==='move'){const c=rankPairs(b,b.sides[i],style).find(r=>l.includes(r.choice));if(c)return c.choice;}
 return ruleCmd(b,i,l,privateWorldBoard(b));
}
// Any unusual menu, no accepted ranked-prefix member, or a forced
// replacement retains the exact previous exhaustive implementation.
function fastNext(b,i,style,check=()=>{},tele=null){
 check();const s=b.sides[i];if(!s.requestState)return null;
 const prev=()=>{if(tele)tele.fallback=(tele.fallback||0)+1;return slowNext(b,i,style,check);};
 if(s.requestState!=='move'||!s.activeRequest||s.activeRequest.wait||s.active.some(m=>m?.volatiles?.revivalblessing))return prev();
 const ranked=rankPairs(b,s,style);if(!ranked.length)return prev();
 const probe=owner.clone(b);
 let ret=null;
 try{
  const slots=slotOptions(probe,i),ps=probe.sides[i];
  if(slots){
   for(const z of ranked){
    check();const p=z.choice.split(', ');
    if(p.length!==slots.length||p.some((v,k)=>!slots[k].has(v))||!direct(probe,i,z.choice))continue;
    if(tele)tele.nativeProbes=(tele.nativeProbes||0)+1;
    ps.clearChoice();
    if(ps.choose(z.choice)&&ps.isChoiceDone()){ret=z.choice;break;}
   }
  }
 }finally{probe.destroy();}
 if(ret!=null){if(tele)tele.direct=(tele.direct||0)+1;return ret;}
 return prev();
}
module.exports={slowNext,fastNext,slotOptions,direct};
