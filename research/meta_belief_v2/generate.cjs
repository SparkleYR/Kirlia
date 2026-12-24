'use strict';
// Independent offline simulator collector. Frozen before any forecasts. Truth
// remains in the scoring process's side of the record, never forecast inputs.
const fs=require('node:fs'),z=require('node:zlib'),crypto=require('node:crypto');
const {owner,sim,ours,step}=require('../../tools/strategy_eval.cjs');
const {fill}=require('../../tools/tournament_panel.cjs');
const {board,publicLines,ruleCmd}=require('../../tools/offline_arena.cjs');
const {arenaLegal}=require('../../tools/recovery_menu.cjs');
const {decode,refKey,rosterKey}=require('../meta_belief/belief.cjs'),{split}=require('./split.cjs');
const protocol=require('./protocol.json'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const priorBytes=fs.readFileSync('out/observed-sets.json'),dataBytes=fs.readFileSync('out/registration-teams.json'),prior=JSON.parse(priorBytes),data=JSON.parse(dataBytes);
if(data.priorSha256!==sha(priorBytes)||owner.runtime.revision!==protocol.native)throw Error('native/prior mismatch');
const panel=split(prior,data).panel;
function game(row,seat,seed,order){
 const opponent=row.sets.map(ref=>{const s=decode(prior,ref);return fill({id:s.species,item:s.item,ability:s.ability,nature:s.nature,attacks:s.moves});});
 for(const team of [ours,opponent])if(!owner.team(team).valid)throw Error('invalid imputed legal registration');
 const teams=seat?[opponent,ours]:[ours,opponent];
 const b=new sim.Battle({formatid:owner.format().id,seed:[931,seed,71,seed%65536],p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])},send(){}});
 const oracle=[],run=b.runAction;
 b.runAction=function(a){
  if(a.choice==='move'){
   const q=x=>({slot:x.pokemon.side.id+'ab'[x.pokemon.position],move:x.move.id,priority:x.priority,speed:x.pokemon.getStat('spe'),form:x.pokemon.species.id});
   oracle.push({turn:this.turn,actor:q(a),pending:this.queue.list.filter(x=>x.choice==='move').map(q)});
  }
  return run.call(this,a);
 };
 const observed=[],steps=[],seen=new Set(),truth={registration:rosterKey(row.sets),members:Object.fromEntries(row.sets.map((s,i)=>[s.family,{key:refKey(s),points:opponent[i].evs.spe??0,registration:opponent[i]}]))};
 try{
  while(!b.ended&&steps.length<protocol.limit){
   const pub=publicLines(b),requests=b.sides.map(s=>s.requestState),turn=b.turn;
   if(requests[seat]==='move'&&protocol.turns.includes(turn)&&!seen.has(turn)){
    seen.add(turn);
    observed.push({turn,before:{publicLines:pub,seat,ownRegistration:ours}});
   }
   const pair=requests.map((k,i)=>{
    if(!k)return null;
    if(k==='teampreview')return 'team '+(i===seat?protocol.own_orders[order]:protocol.opp_orders[order]);
    const probe=owner.clone(b);probe.prng=new sim.PRNG([32,21,21,19]);
    try {const legal=arenaLegal(owner,probe,i),c=ruleCmd(probe,i,legal,board(pub));if(!legal.includes(c))throw Error('illegal choice');return c;}
    finally{probe.destroy();}
   });
   step(b,pair);steps.push(pair);
  }
  if(!b.ended)throw Error('censored battle');
  return {event:row.event,placing:row.placing,playerKey:row.playerKey,seat,seed,order,turns:b.turn,truth,observed,steps,oracle,end:sha(JSON.stringify(publicLines(b)))};
 }finally{b.destroy();}
}
if(require.main===module){
 const result=[];
 for(const row of panel)for(const [n,seed] of protocol.seeds.entries())for(const seat of protocol.seats)for(const order of [0,1]){
  result.push(game(row,seat,seed,order));console.log('completed',result.length,row.event,row.placing,seed,seat,order);
 }
 fs.writeFileSync(process.argv[2],z.gzipSync(JSON.stringify({protocolSha:sha(fs.readFileSync(require.resolve('./protocol.json'))),priorSha:sha(priorBytes),dataSha:sha(dataBytes),games:result})));
 console.log('games',result.length,'prefixes',result.reduce((a,r)=>a+r.observed.length,0));
}
module.exports={game,panel};
