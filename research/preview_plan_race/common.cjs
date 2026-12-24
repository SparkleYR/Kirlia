'use strict';
const crypto=require('node:crypto');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,''),six=x=>x.map(v=>id(typeof v==='string'?v:v.species)).sort().join('/');
function build(dex,rows,variant){return rows.map(m=>{
 const s=dex.species.get(m.species),moves=m.moves.map(x=>dex.moves.get(x)),n=dex.natures.get(m.nature),atk=moves.filter(x=>x.category==='Physical').length,spa=moves.filter(x=>x.category==='Special').length;
 const off=n.plus==='atk'||n.plus==='spa'?n.plus:atk===spa?s.baseStats.atk>=s.baseStats.spa?'atk':'spa':atk>spa?'atk':'spa';
 const slow=n.minus==='spe'||m.moves.some(x=>id(x)==='trickroom')||s.baseStats.spe<=55;
 const fast=variant===1&&!slow||variant===2&&!slow&&s.baseStats.spe>=75;
 const evs=m.sp||((atk+spa)<2&&n.plus!=='atk'&&n.plus!=='spa'?(fast?{hp:32,spe:32,spd:2}:{hp:32,def:17,spd:17}):fast?{hp:2,[off]:32,spe:32}:{hp:32,[off]:32,spd:2});
 return {species:m.species,item:m.item,ability:m.ability,moves:m.moves,nature:m.nature,evs,level:50};
 });}
module.exports={build,six,id,sha};
