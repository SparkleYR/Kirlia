'use strict';
// Reproduce an independently found native-gamestate PRNG hazard, on a fixed
// synthetic TRAINING registration only. This diagnostic inspects a disposable
// clone's state, not the authoritative game PRNG inside the teacher.
const fs=require('node:fs'),{owner,sim,step}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {command,style,stream}=require('../../src/python/kirlia/simulator/md_actions.cjs'),actor=require('../../src/python/kirlia/resources/md-manual-actor.json'),{decide}=require('../../tools/oracle_teacher_v2.cjs');
const x=require('./synthetic_rng_witness.json');const b=new sim.Battle({formatid:owner.format().id,seed:x.first_rng,p1:{name:'A',team:structuredClone(x.teams[0])},p2:{name:'B',team:structuredClone(x.teams[1])}});try{
 for(const cs of x.steps){
  if(b.sides.every(s=>s.requestState==='move')&&b.turn>=3){
   const diagnostics=[];for(let j=0;j<2;j++)for(const useActor of [false,true]){
    const c=owner.clone(b);try{c.prng=new sim.PRNG([71,389,773,1351]);const r=stream(3481+c.turn);const before=c.prng.getSeed();command(c,c.sides[j],r,style(r),useActor?{policy:actor,sample:false,decisions:0,changed:0}:null);
      diagnostics.push({seat:j,actor:useActor,model_query_advanced_inference_world_prng:c.prng.getSeed()!==before});
    }finally{c.destroy();}}
   const ds=decide(b,0,arenaLegal(owner,b,0),{actorChoice:cs[0],seed:153319,deadline:performance.now()+3000,maxTransitions:240,maxNativeCalls:480,mode:'robust'});
   console.log(JSON.stringify({turn:b.turn,diagnostics,simulated_scratch_rng_changes:ds.policy_rng_contaminations_prevented??null,reason:ds.reason,attempted_transitions:ds.transitions}));
  }step(b,cs);
 }
 if(!b.ended)throw Error('missing terminal');console.log(JSON.stringify({terminal_winner:b.winner,turns:b.turn}));
}finally{b.destroy();}
