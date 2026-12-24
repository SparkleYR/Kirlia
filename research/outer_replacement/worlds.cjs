'use strict';
// Pure public scenario reconstruction, no actual hidden brought-four choices,
// held items, spreads, actions, or future seed.
const {forecast,decode}=require('../meta_belief/belief.cjs');
const {data,split,points}=require('../replacement_lab/known-worlds.cjs');
const prior=require('../meta_only/observed-sets.json');
const crypto=require('node:crypto');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const family=(dex,s)=>id(dex.species.get(s).baseSpecies);
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest();
function unit(key){return hash(key).readUInt32BE(0)/4294967296;}
function combo(xs,n){if(n===0)return [[]];if(n<0||xs.length<n)return [];return xs.flatMap((v,i)=>combo(xs.slice(i+1),n-1).map(t=>[v,...t]));}
function weighted(xs,u){
 let sum=xs.reduce((z,x)=>z+x.p,0)*u;
 for(const x of xs){sum-=x.p;if(sum<=0)return x;}
 return xs.at(-1);
}
function decodeKey(k){const [family,index]=k.split('/');return decode(prior,{family,index:+index});}
function create({dex,ctx,sample,deadline=Infinity,reserveIndex=null}){
 const {model,calibration}=data(dex);
 const belief=forecast({dex,model,calibration,publicLines:ctx.public_prefix,seat:ctx.seat,ownRegistration:ctx.own_registration,mode:'order'});
 if(belief.observed.bad)return {reason:'ambiguous public belief'};
 const s=sample.scenario,ledger=sample.ledger,observed=Object.keys(ledger.pokemon.opponent),present=[...s.opponent,...s.bench.opponent].map(r=>r.species);
 const nf=observed.map(n=>family(dex,n));if(new Set(nf).size!==nf.length||nf.length>4)return {reason:'ambiguous known bring-four'};
 const unseen=sample.opponent_preview.filter(n=>!nf.includes(family(dex,n)));
 const reserves=combo(unseen,4-nf.length);if(!reserves.length)return {reason:'no legal reserve completion'};
 // Equal prior over possible *bring combinations* because registration
 // sheets contain no bring-four frequencies. Stratified public seed makes
 // two diverse scenarios reproducible; this is not a fitted event policy.
 const seed=[ctx.seat,ctx.public_prefix,ctx.own_registration.map(r=>id(r.species))];
 const choices=[Math.floor(unit([seed,'bench'])*reserves.length),0];
 choices[1]=reserves.length===1?choices[0]:(choices[0]+Math.max(1,Math.floor(reserves.length/2)))%reserves.length;
 if(reserveIndex!==null){if(!Number.isInteger(reserveIndex)||reserveIndex<0||reserveIndex>=reserves.length)throw Error('unknown public reserve index');choices[0]=reserveIndex;choices[1]=reserveIndex;}
 const scenarios=[],sources=[];
 for(let w=0;w<2;w++){
  const hidden=reserves[choices[w]],members=[...present,...hidden],used=new Set(),built=[],unknown=[],keys=[];
  for(const [j,sp] of members.entries()){
   if(performance.now()>=deadline)return {reason:'public sampling clock'};
   const f=family(dex,sp),d=belief.member[f],native=dex.species.get(sp),known=ledger.pokemon.opponent[sp]??{};
   unknown.push(d?.unknown??1);
   if(!d||d.unknown>=.90)return {reason:'insufficient compatible public member mass',unknown};
   const rows=d.entries.map(e=>({...e,row:decodeKey(e.key)})).filter(x=>
    (native.isMega?id(x.row.formOnMega)===native.id:id(x.row.species)===native.id)&&
    (!x.row.item||!used.has(id(x.row.item)))&&
    !(known.item_active===true&&known.item&&known.item!==id(x.row.item)));
   if(!rows.length)return {reason:'no legal source-linked item/form combination',unknown};
   // Choose independently stratified conditional support, not probability
   // of actual hidden build. For the second world shift the quantile by 0.5.
   const u=(unit([seed,'member',f,j])+w*.5)%1,r=weighted(rows,u),build=r.row,allow=d.points[r.key]||[];
   const evs=points(dex,build,allow,(unit([seed,'points',f])>=.5)!==!!w);
   if(!evs)return {reason:'no legal sampled spread',unknown};
   if(build.item)used.add(id(build.item));keys.push(r.key);
   built.push({species:native.id,item:known.item_active===false?'':build.item,
    ability:known.ability_evidence&&known.ability?known.ability:native.isMega?native.abilities['0']:build.ability,
    moves:build.moves.map(id),nature:build.nature||'Serious',evs});
  }
  scenarios.push({...structuredClone(s),opponent:built.slice(0,s.opponent.length),bench:{own:structuredClone(s.bench.own),opponent:built.slice(s.opponent.length)},known_four:{own:true,opponent:true}});
  sources.push({keys,syntheticReserve: hidden,unknown,pointSamples:built.map(x=>x.evs)});
 }
 if(JSON.stringify(scenarios[0])===JSON.stringify(scenarios[1]))return {reason:'no distinct public uncertainty worlds',sources};
 return {scenarios,sources,ledger,split};
}
module.exports={create,combo,weighted,unit};
