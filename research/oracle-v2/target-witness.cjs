'use strict';
// Fixed, known synthetic boards. Distinguishes native targeting failure from a
// legal requested target being automatically redirected to an occupied slot.
const {owner,step}=require('../../tools/strategy_eval.cjs'),{publicLines}=require('../../tools/offline_arena.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs'),{cases}=require('./tactics.cjs');
const {snapshot,load}=require('../../tools/oracle_teacher_v2.cjs'),{command,stream,style}=require('../../src/python/kirlia/simulator/md_actions.cjs');
for(const [index,copy] of [[0,0],[3,0]]){
 const k=cases[index],b=createPosition(owner,k.scenario,k.ledger),s=snapshot(b),i=index===0?1:0;
 for(const c of index===0?['move 1 1, pass','move 1 2, pass','move 1 -2, pass']:['move 1 1, move 2','move 1 2, move 2']){
  const x=load(s,172177);try{const legal=arenaLegal(owner,x,i);
   if(!legal.includes(c))throw Error('expected legal');const len=publicLines(x).length,other=index===0?'move 2 1, pass':'move 3, pass';
   step(x,i===0?[c,other]:[other,c]);
   console.log(JSON.stringify({id:k.id,cmd:c,reply:other,lines:publicLines(x).slice(len).filter(l=>/^\|(move|faint|win|-fail|-damage|-miss|-immune|-notarget|cant|debug)\|/.test(l)),winner:x.winner||null}));
  }finally{x.destroy();}
 }
 b.destroy();
}
