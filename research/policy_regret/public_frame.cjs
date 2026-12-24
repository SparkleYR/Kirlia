'use strict';
// A policy-perceived spectator history in the hypothetical local world.
// Root constructor setup logs are never appended: they reveal assumed
// unseen reserve identities, reset fields and contain artificial transitions.
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const privateLine=l=>typeof l!=='string'||/^\|(split|request|sideupdate|updatepoke|choice)\|/.test(l);
const setupLine=l=>/^\|(poke|teampreview|teamsize|clearpoke|player|start|tier|gametype|gen|rule)\|?/.test(l);
function swap(line){
 return line.split('|').map((field,j)=>j<2?field:field.replace(/(^|[\s,])p([12])([ab]?)(?=[:\s,]|$)/g,(_,a,s,k)=>a+'p'+(3-(+s))+k)).join('|');
}
function stitched({prefix,originalSeat,suffix,stableSlots}){
 if(!Array.isArray(prefix)||!Array.isArray(suffix)||![0,1].includes(originalSeat)||prefix.some(privateLine)||suffix.some(privateLine))throw Error('spectator-only prefix/suffix required');
 if(stableSlots!==true)throw Error('Unresolved synthetic slot remapping: no policy-specific frame');
 if(suffix.some(setupLine))throw Error('Synthetic reconstruction setup is not a public future suffix');
 const p=originalSeat?prefix.map(swap):[...prefix];
 return [...p,...suffix];
}
function frame({prefix,originalSeat,suffix,stableSlots,seat,ownRegistration,ownRequest,legal}){
 if(![0,1].includes(seat)||!Array.isArray(ownRegistration)||ownRegistration.length!==6||!ownRequest||ownRequest.side?.id!=='p'+(seat+1)||
 !Array.isArray(legal)||!legal.length||legal.some(c=>typeof c!=='string'))throw Error('acting own registration/request/legal menu required');
 const lines=stitched({prefix,originalSeat,suffix,stableSlots});
 if(lines.some(l=>/^\|(win\||tie(?:\||$))/.test(l)))throw Error('no policy request after terminal public outcome');
 // Only these explicitly whitelisted declassified fields cross the policy
 // boundary. Do not forward another Side, actual RNG or future suffix.
 return {seat,public_prefix:lines,own_registration:structuredClone(ownRegistration),own_request:structuredClone(ownRequest),own_legal:[...legal]};
}
module.exports={stitched,frame,swap};
