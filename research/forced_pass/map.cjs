'use strict';
/** Own controlled side + current verified native legal commands only. Callers derive legal from the live up-to-date cloned native battle. */
function mapNativeSwitches(side,legal){
 const force=side.activeRequest?.forceSwitch;if(!Array.isArray(force)||force.length!==2||!force.some(Boolean))return null;
 if(force.some((v,k)=>v&&side.slotConditions?.[k]?.revivalblessing))return null;
 const bench=side.pokemon.map((m,i)=>({id:m.species.id,slot:i+1,by:m})).filter(q=>q.by.hp>0&&!q.by.fainted&&!q.by.isActive);
 const need=Math.min(force.filter(Boolean).length,bench.length);if(!need||!Array.isArray(legal)||!legal.length||new Set(legal).size!==legal.length)return null;
 const mapped=[];
 for(const cmd of legal){const tok=cmd.split(', ');if(tok.length!==2)return null;const ids=[];for(const [k,z] of tok.entries()){
 if(z==='pass'){ids.push(null);continue;}const match=/^switch ([1-6])$/.exec(z);if(!match||!force[k])return null;const m=bench.find(b=>b.slot===Number(match[1]));if(!m||ids.includes(m.id))return null;ids.push(m.id);}
 if(ids.filter(Boolean).length!==need)return null;mapped.push(ids);}
 if(new Set(mapped.map(x=>JSON.stringify(x))).size!==mapped.length)return null;return mapped;
}
module.exports={mapNativeSwitches};
