'use strict';
// Immutable own visible requests + spectator events ONLY. Exact PP observations
// refresh facts. Infer a 1-PP deduction only for a proved natural direct move
// selected from a complete acknowledged request, no possible Pressure/PP
// manipulation, and known prior PP. Otherwise retain UNKNOWN until visible.
const {ownRequest,menu}=require('../meta_independent_next/raw-menu.cjs'),T1=require('../meta_detached_t1/project.cjs'),{normalize}=require('../../tools/recovery_projection.cjs');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function fail(x){throw Error('Detached own-history unsupported: '+x);}
function reconstruct(owner,frame,revision){
 const {seat,ownRegistration}=frame,dex=owner.sim.Dex.mod('champions'),family=s=>id(dex.species.get(s).baseSpecies),ownID='p'+(1+seat),oppID='p'+(2-seat),lines=T1.previewPrefix(frame.publicPrefix),history=frame.history;
 if(!Array.isArray(history)||!history.length||Object.keys(frame).some(k=>!['seat','turn','publicPrefix','ownRequest','ownRegistration','history'].includes(k))||![0,1].includes(seat)||!Number.isInteger(frame.turn)||frame.turn<2)fail('own-history frame');
 const roster=new Map(ownRegistration.map(m=>[family(m.species),m]));if(roster.size!==6||roster.has(''))fail('unique own registered six required');
 const obs=history.map(row=>{
  if(!row||Object.keys(row).some(k=>!['turn','publicPrefix','ownRequest','acceptedCommand'].includes(k))||!Number.isInteger(row.turn)||row.turn<1||row.turn>frame.turn)fail('acknowledged own history schema');
  return {turn:row.turn,lines:T1.previewPrefix(row.publicPrefix),request:ownRequest(row.ownRequest,seat),command:row.acceptedCommand};
 });
 const initial=obs[0],q=ownRequest(frame.ownRequest,seat);
 if(initial.turn!==1||!initial.request.active||initial.request.side.pokemon.length!==4||!q.active||q.side.pokemon.length!==4)fail('pristine T1 and current ordinary move request required');
 T1.project(owner,{seat,turn:1,publicPrefix:initial.lines,ownRequest:initial.request,ownRegistration},revision);
 for(const o of obs)if(!menu(o.request).includes(o.command))fail('historical own accepted command absent from acknowledged raw offer');
 const by=new Map(initial.request.side.pokemon.map((r,j)=>{
  const key=family(r.details.split(',')[0]),src=roster.get(key);if(!src)fail('initial own chosen registration mismatch');
  return [key,{key,source:src,moves:src.moves.map(id),pp:Object.fromEntries(src.moves.map(m=>[id(m),T1.pp(dex.moves.get(m))])),active:j<2,entries:j<2?1:0,actions:0,actionsUnknown:false,last:null,fainted:false,departed:false,queued:null,item:id(r.item),itemAtLast:null,itemChanged:false,ppUnknownReason:{}}];
 }));
 if(by.size!==4)fail('unique own chosen four required');
 const slots=initial.request.side.pokemon.slice(0,2).map(r=>family(r.details.split(',')[0])),start=normalize(initial.lines);
 const foeSlots=['a','b'].map(s=>start.raw[oppID+s]?.species||null);let pressureUnknown=initial.lines.filter(l=>l.startsWith('|poke|'+oppID+'|')).some(l=>Object.values(dex.species.get(l.split('|')[3]?.split(',')[0]).abilities||{}).map(id).some(a=>['illusion','trace'].includes(a))),offset=initial.lines.length,ppInferred=0,ppRefreshed=0,ppMarkedUnknown=0;
 const ppUnknown=(h,m,why)=>{if(h.pp[m]!==null)ppMarkedUnknown++;h.pp[m]=null;h.ppUnknownReason[m]=why;};
 const allPPUnknown=(h,why)=>h.moves.forEach(m=>ppUnknown(h,m,why));
 function possiblePressure(){
  return pressureUnknown||foeSlots.some(s=>s&&Object.values(dex.species.get(s).abilities||{}).map(id).includes('pressure'));
 }
 function ppRefresh(req){
  const mons=req.side.pokemon;
  if(mons.length!==4||new Set(mons.map(r=>family(r.details.split(',')[0]))).size!==4||mons.some(r=>!by.has(family(r.details.split(',')[0]))))fail('own selected identities changed');
  for(let i=0;i<2;i++){
   const r=mons[i],key=family(r.details.split(',')[0]),h=by.get(key);
   if(slots[i]!==key)fail('own visible slot order disagrees with spectator ledger');
   if(h.item!==id(r.item))h.itemChanged=true;h.item=id(r.item);
   if(!req.active||!req.active[i]||r.condition.endsWith(' fnt'))continue;
   for(const m of req.active[i].moves||[]){
    const mid=id(m.id);if(!h.moves.includes(mid))fail('unknown/called move in own active request');
    const max=T1.pp(dex.moves.get(mid));
    if(m.pp==null||m.maxpp==null)continue; // not a proof; do not fill it
    if(!Number.isInteger(m.pp)||m.pp<0||m.pp>max||m.maxpp!==max)fail('invalid visible PP');
    h.pp[mid]=m.pp;delete h.ppUnknownReason[mid];ppRefreshed++;
   }
  }
  for(const r of mons){const h=by.get(family(r.details.split(',')[0]));if(h.fainted!==r.condition.endsWith(' fnt'))fail('own faint/revival identity contradiction');if(h.item!==id(r.item))h.itemChanged=true;h.item=id(r.item);}
 }
 function nextCommands(o){
  if(!o.request.active)return; // accepted forced switch/revival phase: no
  // new ordinary move queue. Other original actor may still act later.
  const cmds=o.command.split(', ');
  for(let j=0;j<2;j++){
   const h=by.get(slots[j]),r=o.request.active[j],raw=cmds[j]||'pass';
   if(h.queued){h.actionsUnknown=true;allPPUnknown(h,'unobserved prior queued action');h.queued=null;}
   if(!raw.startsWith('move '))continue;
   const k=+raw.split(' ')[1]-1,m=r?.moves?.[k],mid=id(m?.id);
   if(!h.moves.includes(mid))fail('acknowledged move not original known slot');
   const complete=r.moves.length===h.moves.length&&r.moves.every(z=>h.moves.includes(id(z.id))&&z.pp!=null&&z.maxpp!=null);
   h.queued={move:mid,complete,turn:o.turn};
  }
 }
 function event(l){
  const [,k,who,arg]=l.split('|');
  if(/\|typechange\||\|typeadd\|/.test(l))fail('public dynamic typing awaiting separate corrected projection');
  if(/\[partiallytrapped\]|\|move: (?:Fire Spin|Whirlpool|Sand Tomb|Wrap|Bind|Infestation|Magma Storm|Thunder Cage|Snap Trap)\|/i.test(l))fail('public binding/residual awaiting separate corrected projection');
  if(/Revival Blessing|Lunar Dance|Healing Wish/i.test(l)&&k!=='poke')fail('revival or healing-transfer history not yet qualified');
  if(/Spite|Eerie Spell|Grudge|Leppa Berry|PP restored|PP was reduced/i.test(l)&&k!=='poke'){
   for(const h of by.values())if(h.entries&&!h.fainted)allPPUnknown(h,'public possible PP manipulation');
  }
  if((k==='-ability'&&l.includes('|[from]'))||/\|(?:Skill Swap|Role Play|Entrainment|Simple Beam|Worry Seed|Doodle|Trace|Mummy|Wandering Spirit|Lingering Aroma)\|/i.test(l))pressureUnknown=true;
  const foe=new RegExp('^'+oppID+'([ab]):').exec(who||'');
  if(foe){const i=foe[1]==='a'?0:1;
   if(['switch','drag','detailschange'].includes(k))foeSlots[i]=id(arg?.split(',')[0]);
   if(k==='faint')foeSlots[i]=null;
   if(['swap','replace','-transform'].includes(k))pressureUnknown=true;
  }
  const own=new RegExp('^'+ownID+'([ab]):').exec(who||'');if(!own)return;
  const i=own[1]==='a'?0:1,h=by.get(slots[i]);if(!h)fail('own slot identity missing');
  if(['replace','swap','-transform'].includes(k))fail('ambiguous transformed/swapped own slot');
  if(k==='switch'||k==='drag'){
   const incoming=family(arg?.split(',')[0]),next=by.get(incoming);
   if(!next||next.active||next.fainted)fail('incoming own identity ambiguous or revival');
   h.active=false;h.departed=true;h.last=null;h.queued=null;next.active=true;next.entries++;next.actions=0;next.actionsUnknown=false;next.last=null;next.queued=null;next.itemChanged=false;next.itemAtLast=null;slots[i]=incoming;return;
  }
  if(k==='faint'){h.fainted=true;h.active=false;h.last=null;h.queued=null;return;}
  if(k==='-item'||k==='-enditem'){h.item=k==='-item'?id(arg):'';h.itemChanged=true;}
  if(k==='move'||k==='cant'){
   const queued=h.queued,mid=k==='move'?id(arg):queued?.move;
   if(!queued||k==='move'&&l.includes('|[from]')||k==='move'&&mid!==queued.move){
    h.actionsUnknown=true;allPPUnknown(h,'called/external/unmatched action');h.queued=null;return;
   }
   h.actions++;h.queued=null;
   if(k==='move'){
    h.last=mid;h.itemAtLast=h.item;h.itemChanged=false;
    if(queued.complete&&!possiblePressure()&&Number.isInteger(h.pp[mid])&&h.pp[mid]>0){h.pp[mid]--;ppInferred++;}
    else ppUnknown(h,mid,'natural move without proof of exact single PP');
   }else ppUnknown(h,queued.move,'natural denial PP not exactly established');
  }
 }
 for(const [j,o] of obs.entries()){
  if(j===0){ppRefresh(o.request);nextCommands(o);continue;}
  if(o.lines.length<offset||JSON.stringify(lines.slice(0,o.lines.length))!==JSON.stringify(o.lines))fail('nonmonotone or nonmatching immutable spectator history');
  for(const l of lines.slice(offset,o.lines.length))event(l);offset=o.lines.length;ppRefresh(o.request);nextCommands(o);
 }
 if(offset>=lines.length||JSON.stringify(lines.slice(0,initial.lines.length))!==JSON.stringify(initial.lines))fail('current spectator prefix does not extend prior observation');
 for(const l of lines.slice(offset))event(l);ppRefresh(q);
 // At a new ordinary request no prior queued natural action may remain
 // unexplained for a still-active, nonfainted member.
 for(const h of by.values())if(h.queued&&h.active&&!h.fainted){h.actionsUnknown=true;allPPUnknown(h,'unobserved pending natural action');h.queued=null;}
 return {by,slots,request:q,lines,dex,ppInferred,ppRefreshed,ppMarkedUnknown};
}
module.exports={reconstruct};
