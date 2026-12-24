'use strict';
// Metadata-only corrected 7aa native stat callbacks. No battle participants,
// actions, RNG draws, future trace, actual opponent, or damage sampling.
const N=require('../preview_breadth/native.cjs');
function open(){const b=new N.sim.Battle({formatid:N.FORMAT,send(){}});return {dex:b.dex,revision:N.owner.runtime.revision,stats:(base,row)=>b.spreadModify(base,row),close:()=>b.destroy()};}
module.exports={open};
