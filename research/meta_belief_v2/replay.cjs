'use strict';
const crypto=require('node:crypto'),z=require('node:zlib'),fs=require('node:fs');
const {owner,sim,ours,step}=require('../../tools/strategy_eval.cjs'),{fill}=require('../../tools/tournament_panel.cjs'),{publicLines}=require('../../tools/offline_arena.cjs'),{decode,rosterKey}=require('../meta_belief/belief.cjs'),{split}=require('./split.cjs');
const prior=JSON.parse(fs.readFileSync('out/observed-sets.json')),data=JSON.parse(fs.readFileSync('out/registration-teams.json')),panel=split(prior,data).panel;
const log=JSON.parse(z.gunzipSync(fs.readFileSync(process.argv[2])));const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
let verified=0,prefixes=0;
for(const g of log.games){
 const r=panel.find(r=>r.event===g.event&&r.playerKey===g.playerKey&&rosterKey(r.sets)===g.truth.registration);
 if(!r)throw Error('heldout roster not reproducible');
 const foe=r.sets.map(q=>{const s=decode(prior,q);return fill({id:s.species,item:s.item,ability:s.ability,nature:s.nature,attacks:s.moves});});
 const teams=g.seat?[foe,ours]:[ours,foe];
 const b=new sim.Battle({formatid:owner.format().id,seed:[931,g.seed,71,g.seed%65536],p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])},send(){}});
 const expected=new Map(g.observed.map(r=>[r.turn,r.before.publicLines]));
 try{
  for(const pair of g.steps){
   if(b.ended)throw Error('extra commands');
   if(expected.has(b.turn)&&b.sides[g.seat].requestState==='move'){
    if(hash(publicLines(b))!==hash(expected.get(b.turn)))throw Error('prefix mismatch');
    expected.delete(b.turn);prefixes++;
   }
   step(b,pair);
  }
  if(expected.size||!b.ended||b.turn!==g.turns||hash(publicLines(b))!==g.end)throw Error('transcript mismatch');
  verified++;
 }finally{b.destroy();}
}
console.log(JSON.stringify({verified,prefixes}));
