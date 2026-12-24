'use strict';
// Secondary mechanism diagnostics, not tournament observations or phone replays.
// Judge root decisions on distinct seeds with a frozen continuation policy that
// neither nominates roots nor supplies the decision-time screening/confirmation.
const {performance}=require('node:perf_hooks');
const {owner,sim,seat}=require('./strategy_eval.cjs');
const {command:frozen}=require('../src/python/kirlia/simulator/md_actions.cjs');
const {actions,key,menuMap,privateWorldBoard}=require('./recovery_actions.cjs');
const {createPosition}=require('./practice_native_position.cjs');
const {runPolicy:actor}=require('./recovery_actor_policy.cjs');
const {runPolicy:verify,nominate}=require('./practice_winpath_policy.cjs');
const {fixtures,position}=require('./endgame_guidance_fixtures.cjs');
const mon=(species,ability,moves,nature='Adamant')=>({species,ability,moves,nature,evs:{atk:32,spe:32,hp:2}});
const focusCases=[
 {id:'clean-up-before-poison',own:[mon('sneasler','unburden',['protect','closecombat'],'Jolly')],opponent:[mon('heatran','flashfire',['flashcannon'],'Modest')],hp:[[.005],[.12]],ownState:{sneasler:{status:'psn',last_move:'protect',protected_turn:7,protect_chain:1}}},
 {id:'endangered-priority',own:[mon('rillaboom','grassysurge',['grassyglide','highhorsepower','woodhammer']),mon('sneasler','unburden',['closecombat','direclaw','protect'],'Jolly')],opponent:[mon('froslassmega','snowwarning',['icebeam','shadowball','protect'],'Timid'),mon('sneasler','unburden',['closecombat','fakeout','protect'],'Jolly')],hp:[[.12,.76],[.08,.82]],opponentState:{sneasler:{active_turns:0}},field:{terrain:{id:'grassyterrain',remaining:[2,2]},weather:{id:'snowscape',remaining:[2,2]}}},
 ...['preservation','wind-expiry','room-expiry','two-versus-one','recovery-pp'].map(id=>fixtures.find(x=>x.id===id))
];
function finish(b,row,n){
 const x=owner.clone(b),controllers=[0,1].map(i=>seat(n,i,'actor'));let phase=0;
 try{x.prng=new sim.PRNG([3437,n,(17*n+1)%65536,(149*n+9)%65536]);
  while(!x.ended&&phase<64){
   const pending=x.sides.map(s=>!!s.requestState);
   const pair=x.sides.map((s,i)=>{if(!pending[i])return null;if(!phase&&!i)return row;
    const c=controllers[i],cmd=frozen(x,s,c.r,c.style,c.actor);
    if(!owner.legal(x,i).includes(cmd))throw Error('Unmapped held-out continuation');
    return cmd;});
   for(let i=0;i<2;i++)if(pending[i]&&!x.choose(x.sides[i].id,pair[i]))throw Error('Held-out continuation rejected');
   phase++;
  }
  return !x.ended?null:x.winner===x.p1.name?1:x.winner===x.p2.name?0:.5;
 }finally{x.destroy();}
}
function audit(f,role,verifier=verify,nominees=nominate){
 const {scenario,ledger}=position(owner,f,role);
 const req={joint:true,scenarios:[scenario],ledger},b=createPosition(owner,scenario,ledger);
 try{
  const t=performance.now(),a=actor(req,'recovery-seed',()=>{},{maxChoose:480,softMs:3000}),seedms=performance.now()-t;
  if(!a.complete)throw Error('Actor did not finish');
  const pub=privateWorldBoard(b),mapped=menuMap(b.p1,owner.legal(b,0),pub),anchor=a.actions[0].slate[0],cmd=mapped.get(key(anchor));
  if(!cmd)throw Error('Missing synthetic actor command');
  const v=verifier({...req,incumbent:anchor},'winpath-verify',()=>{},{maxChoose:480-a.nodes,softMs:Math.max(0,2600-seedms)});
  const elapsed=performance.now()-t,rev=v.complete&&elapsed<2700?mapped.get(key(v.actions[0].slate[0])):cmd;
  if(!rev)throw Error('Missing challenger command');
  const rows=nominees(b,cmd),seeds=[41479,42509,43117,44449],scores=Object.fromEntries(rows.map(c=>[c,seeds.map(n=>finish(b,c,n))]));
  const separable=seeds.some((_,i)=>new Set(Object.values(scores).map(z=>z[i]).filter(x=>x!==null)).size>=2);
  return {id:f.id,role,actor:cmd,revised:rev,decision_ms:elapsed,actor_ms:seedms,native:a.nodes+v.nodes,reason:v.reason,sensitive:separable,
   actor_score:scores[cmd],revised_score:scores[rev],scores};
 }finally{b.destroy();}
}
if(require.main===module){const broad=process.argv.includes('--broader')?require('./practice_winpath_breadth.cjs'):null;
 for(const f of focusCases)for(const role of [1,2])console.log(JSON.stringify(audit(f,role,broad?.runPolicy,broad?.broader)));
}
module.exports={audit,finish,focusCases};
