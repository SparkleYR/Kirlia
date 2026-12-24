'use strict';
// Synthetic public-board twins with legally hidden alternatives. No sealed registrations.
const A=require('node:assert/strict'),{owner}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{publicLines}=require('../../tools/offline_arena.cjs'),H=require('./match.cjs'),fs=require('node:fs');
function test(modelFile){
 const S=require('../shared_student_v2/student.cjs'),m=S.validate(JSON.parse(fs.readFileSync(modelFile))),samples=[];
 for(let i=0;i<2;i++){const c={...H.synthetic('student'),seat:i},{b,reg}=H.make(c,{rosters:[]});try{
 const orders=i?[c.lead,c.own]:[c.own,c.lead];for(let s=0;s<2;s++)A.ok(b.choose(b.sides[s].id,'team '+orders[s]));
 const prime=b.prng.getSeed(),logs=H.hash(publicLines(b)),twins=[H.isolation(b),H.isolation(b),H.isolation(b)];try{
 const result=[];for(let j=0;j<3;j++){const w=twins[j],opp=w.sides[1-i];
 if(j===1){const mon=opp.pokemon.find(p=>!p.isActive);mon.storedStats.spe=Math.max(1,mon.storedStats.spe-1);mon.item=mon.item==='leftovers'?'sitrusberry':'leftovers';}
 if(j===2)w.prng=new owner.sim.PRNG([117,131,149,163]);const legal=arenaLegal(owner,w,i);const ctx=S.makePublicContext(w.sides[i],reg[i],i,publicLines(w));
 A.deepEqual(Object.keys(ctx).sort(),['own','own_registration','public_prefix','seat']);const r=S.rank(m,w.dex,ctx,legal,legal[0],Infinity,{diagnostic:true});result.push({ctx:H.hash(ctx),legal:H.hash(legal),choice:r.choice,gain:r.gain??null});
 }
 A.deepEqual(result[0],result[1]);A.deepEqual(result[0],result[2]);A.equal(H.hash(publicLines(b)),logs);A.deepEqual(b.prng.getSeed(),prime);samples.push({seat:i,checks:result.length,public_hash:result[0].ctx});}
 finally{twins.forEach(w=>w.destroy());}
 }finally{b.destroy();}}
 return {native_hidden_or_rng_twins:6,untouched_authoritative_native:2,samples};
}
if(require.main===module)console.log(JSON.stringify(test(process.argv[2]),null,2));module.exports={test};
