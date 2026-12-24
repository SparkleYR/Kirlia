'use strict';
// Product policy for our automated seat, NOT simulator legality or an inference
// about the opponent. Only direct single-user protect moves are counted:
// Endure and team guards have different effects. No prior turn is consulted.
const personal=new Set(['protect','detect','banefulbunker','burningbulwark','kingsshield','spikyshield','silktrap','obstruct','maxguard']);
function singleProtectMenu(request,legal){
 const guards=(request.active||[]).map(slot=>new Set((slot?.moves||[]).flatMap((m,i)=>personal.has(m.id)?[i+1]:[])));
 if(guards.filter(s=>s.size).length<2)return legal;
 const allowed=legal.filter(c=>c.split(', ').reduce((n,part,i)=>{
  const m=/^move (\d+)(?: |$)/.exec(part);
  return n+Number(!!m&&guards[i]?.has(Number(m[1]))===true);
 },0)<=1);
 if(!allowed.length)throw Error('Doubles policy conflict: every legal joint command uses two personal Protect moves; no automated action submitted.');
 return allowed;
}
module.exports={singleProtectMenu,personal};
