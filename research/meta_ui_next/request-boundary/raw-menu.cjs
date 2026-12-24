'use strict';
// Exact port of independently qualified teacher_adapter/menu.py on 7aa.
// A visible request is NOT an omniscient legality mask: unavailable choices
// caused by hidden Imprison/trapping remain listed until native rejects them.
function fail(x){throw Error('Unsupported public raw menu: '+x);}
function sorted(x){return [...new Set(x)].sort();}
function loc(m,i){const ally=i?-1:-2,self=-1-i;
 if(['normal','any'].includes(m))return [ally,1,2];
 if(m==='adjacentFoe')return [1,2];if(m==='adjacentAlly')return [ally];if(m==='adjacentAllyOrSelf')return [ally,self];return [null];}
function menu(request){
 if(request?.wait===true)return [];
 const mons=request?.side?.pokemon;if(!Array.isArray(mons)||mons.length<2||mons.length>6)fail('own side');
 if(request.teamPreview){
  if(request.maxChosenTeamSize!==4||mons.length!==6)fail('not pick four M-D');
  return sorted(Array.from({length:6},(_,i)=>i+1).flatMap(a=>Array.from({length:6},(_,i)=>i+1).filter(b=>b!==a).flatMap(b=>Array.from({length:6},(_,i)=>i+1).filter(c=>![a,b].includes(c)).flatMap(c=>Array.from({length:6},(_,i)=>i+1).filter(d=>![a,b,c].includes(d)).map(d=>'team '+a+b+c+d)))));
 }
 const faint=m=>String(m?.condition||'').endsWith(' fnt'),bench=mons.flatMap((m,i)=>!m.active&&!faint(m)?['switch '+(i+1)]:[]),pair=slots=>slots[0].flatMap(a=>slots[1].map(b=>[a,b])),switches=a=>a.filter(s=>s.startsWith('switch '));
 if(request.forceSwitch!=null){
  const f=request.forceSwitch;if(f.length!==2||!f.some(Boolean))fail('forced slots');
  const rev=f.flatMap((v,i)=>v&&mons[i].reviving?[i]:[]);
  if(rev.length){
   if(f.filter(Boolean).length!==1||rev.length!==1)fail('unqualified joint revival');
   const opts=mons.flatMap((m,i)=>faint(m)?['switch '+(i+1)]:[]);if(!bench.length)opts.push('pass');if(!opts.length)fail('no revival target');
   return sorted(opts.map(x=>rev[0]?'pass, '+x:x+', pass'));
  }
  const need=Math.min(bench.length,f.filter(Boolean).length),out=pair(f.map(x=>x?[...bench,'pass']:['pass'])).filter(a=>switches(a).length===need&&new Set(switches(a)).size===need).map(a=>a.join(', '));
  if(!out.length)fail('no replacement');return sorted(out);
 }
 const active=request.active;if(!Array.isArray(active)||active.length!==2)fail('doubles move request');
 const slots=active.map((state,i)=>{
  if(state==null||faint(mons[i])||mons[i].commanding)return ['pass'];
  if(['canTerastallize','canDynamax','canZMove'].some(k=>state[k]))fail('non-Champions gimmick');
  const mega=['',...(state.canMegaEvo?[' mega']:[]),...(state.canMegaEvoX?[' megax']:[]),...(state.canMegaEvoY?[' megay']:[])];
  const out=(state.moves||[]).flatMap((m,j)=>m.disabled?[]:loc(m.target,i).flatMap(t=>mega.map(g=>'move '+(j+1)+(t==null?'':' '+t)+g)));
  if(!state.trapped)out.push(...bench);if(!out.length)fail('no move option');return out;
 });
 const out=pair(slots).filter(a=>new Set(switches(a)).size===switches(a).length&&a.filter(s=>/ mega(?:x|y)?$/.test(s)).length<=1).map(a=>a.join(', '));if(!out.length)fail('empty move menu');return sorted(out);
}
function ownRequest(req,seat){
 if(req?.side?.id!=='p'+(seat+1))fail('wrong own request');
 const id=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,''),mons=req.side.pokemon.map(m=>{
  const row={ident:m.ident,details:m.details,condition:m.condition,active:!!m.active,commanding:!!m.commanding,reviving:!!m.reviving,item:id(m.item),ability:id(m.ability),baseAbility:id(m.baseAbility),stats:{...(m.stats||{})},moves:(m.moves||[]).map(id)};return row;
 });
 const out={side:{id:req.side.id,pokemon:mons}};
 for(const k of ['wait','teamPreview'])if(req[k])out[k]=true;
 if('maxChosenTeamSize' in req)out.maxChosenTeamSize=req.maxChosenTeamSize;
 if('forceSwitch' in req)out.forceSwitch=req.forceSwitch.map(Boolean);
 if('active' in req)out.active=req.active.map(s=>{
  if(s==null)return null;const slot={moves:(s.moves||[]).map(m=>({id:id(m.id||m.move),target:m.target,pp:m.pp,maxpp:m.maxpp,disabled:!!m.disabled}))};
  for(const k of ['trapped','maybeTrapped','canMegaEvo','canMegaEvoX','canMegaEvoY','canTerastallize','canDynamax','canZMove'])if(s[k])slot[k]=true;
  return slot;
 });
 return out;
}
function visibleUpdate(before,after,attempted){
 const seat=before.side.id==='p1'?0:1;
 before=ownRequest(before,seat);after=ownRequest(after,seat);
 const old=menu(before),next=menu(after);
 if(next.length>=old.length||next.some(x=>!old.includes(x))||next.includes(attempted))fail('no restrictive own menu update');
 const strip=r=>{r=structuredClone(r);for(const s of r.active||[]){if(!s)continue;delete s.trapped;delete s.maybeTrapped;for(const m of s.moves||[])delete m.disabled;}return r;};
 if(JSON.stringify(strip(before))!==JSON.stringify(strip(after)))fail('non-visible changed request field');
 return {old:old.length,next:next.length};
}
module.exports={menu,ownRequest,visibleUpdate};
