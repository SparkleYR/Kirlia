'use strict';
// Replay unchanged native engine: no labels, observation hooks, policies, or forecast code.
const fs=require('node:fs'),z=require('node:zlib'),{createHash}=require('node:crypto'),{owner,sim,ours}=require('../../tools/strategy_eval.cjs'),{publicLines}=require('../../tools/offline_arena.cjs'),{fill}=require('../../tools/tournament_panel.cjs');
function main(){
 const [registrations,saved]=process.argv.slice(2),rows=JSON.parse(fs.readFileSync(registrations)),games=JSON.parse(z.gunzipSync(fs.readFileSync(saved)));
 for(const g of games){const c=g.c,opp=rows[c.r].team.map(m=>fill({id:m.species,attacks:m.moves,nature:m.nature,item:m.item,ability:m.ability})),reg=c.seat?[opp,ours]:[ours,opp],b=new sim.Battle({formatid:owner.format().id,seed:[717,c.seed,991,(c.seed*71)%65536],send(){},p1:{name:'A',team:structuredClone(reg[0])},p2:{name:'B',team:structuredClone(reg[1])}});
  try{for(const cmd of g.steps)for(const [i,q] of cmd.entries())if(q&&!b.choose(b.sides[i].id,q))throw Error('illegal saved command');if(!b.ended||b.turn!==g.turns||(b.winner||'draw')!==g.outcome||createHash('sha256').update(JSON.stringify(publicLines(b))).digest('hex')!==g.public_end_sha256)throw Error('native verification mismatch');
  }finally{b.destroy();}}
 console.log(games.length,'complete games independently replayed including public transcript and terminal state');
}
main();
