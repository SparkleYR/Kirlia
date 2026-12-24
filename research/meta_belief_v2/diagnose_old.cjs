'use strict';
const fs=require('node:fs'),z=require('node:zlib');
const {runtime}=require('../../tools/offline_arena.cjs'),{normalize,reduce}=require('../../tools/recovery_projection.cjs');
const old=require('../meta_belief/belief.cjs'),{extract}=require('./order.cjs');
const owner=runtime(),dex=owner.sim.Dex.mod('champions'),ID=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,''),inc=(x,k)=>x[k]=(x[k]||0)+1;
const g=JSON.parse(z.gunzipSync(fs.readFileSync(process.argv[2]))).games;
const oldReasons={},newReasons={},overlap={old:0,new:0,newPairs:0,prefixes:0,futureAmbiguity:0};
for(const game of g)for(const q of game.observed){
 const args={dex,...q.before},o=old.observations(args),derived=extract(args),p=args.publicLines;
 overlap.prefixes++;overlap.old+=Number(o.orders.length>0);overlap.new+=Number(derived.orders.length>0);overlap.newPairs+=derived.orders.length;
 for(const [k,v] of Object.entries(derived.diagnostics))newReasons[k]=(newReasons[k]||0)+v;
 const turns=[];let current=null;
 for(let i=0;i<p.length;i++){
  const l=p[i],[,k,w,m]=l.split('|');
  if(k==='turn'){current={i,moves:[]};turns.push(current);}
  if(k==='move'&&!l.includes('|[from]')&&current){const slot=/^(p[12][ab]):/.exec(w)?.[1];if(slot)current.moves.push({slot,m:ID(m),i});}
 }
 let global=o.bad||p.some(s=>/\|(\-transform|swap|replace)\||\|.*(swamp|neutralizing gas|quick claw|custap berry|quick draw|quash|after you|dancer)\|/i.test(s));
 const safe=/^\|(?:-damage|-supereffective|-resisted|-crit|-hitcount|-immune|-fail|-miss|-notarget|-anim|-mustrecharge)\|/;
 for(const t of turns){
  if(t.moves.length<2){inc(oldReasons,'fewerThanTwoObservedActions');continue;}
  const [a,b]=t.moves,x=p.slice(a.i+1,b.i),norm=normalize(p.slice(0,a.i)),view=reduce(dex,norm.lines,args.seat,args.ownRegistration);
  if(global){inc(oldReasons,'wholePrefixAmbiguity');const earlier=old.observations({...args,publicLines:p.slice(0,b.i+1)});if(earlier.orders.length)overlap.futureAmbiguity++;continue;}
  if(a.slot.slice(0,2)===b.slot.slice(0,2)){inc(oldReasons,'sameSideFirstActions');continue;}
  if(x.some(l=>!safe.test(l))){
   if(x.some(l=>l.startsWith('|faint|')))inc(oldReasons,'interveningKO');
   else if(x.some(l=>/^\|-(?:boost|unboost|setboost)\|.*\|(?:atk|spa|def|spd|accuracy|evasion)\|/.test(l)))inc(oldReasons,'nonSpeedStageEvent');
   else if(x.some(l=>/^\|-(?:boost|unboost|setboost)\|.*\|spe\|/.test(l)))inc(oldReasons,'speedStageEvent');
   else inc(oldReasons,'otherInterveningEvent');continue;
  }
  const ordinary=m=>{const v=dex.moves.get(m);return v.exists&&v.category!=='Status'&&v.priority===0&&v.type!=='Flying'&&!v.flags?.heal&&m!=='grassyglide';};
  if(!ordinary(a.m)||!ordinary(b.m)){inc(oldReasons,'ordinaryMoveGate');continue;}
  if(norm.issues.length||view.issues.length){inc(oldReasons,'projectionIssues');continue;}
  if(view.field.terrain){inc(oldReasons,'ambientTerrain');continue;}
  if(view.field.weather||view.field.magicroom||Object.keys(view.field).some(k=>k!=='trickroom')){inc(oldReasons,'otherField');continue;}
  if(Object.values(view.pairs).length){inc(oldReasons,'commanderGate');continue;}
  inc(oldReasons,'actorOrNativeSpeedOrHistoricalTransferGate');
 }
}
console.log(JSON.stringify({oldReasons,newReasons,overlap},null,2));
