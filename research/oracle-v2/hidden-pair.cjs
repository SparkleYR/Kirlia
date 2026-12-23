'use strict';
// Same public decision, two concealed items. Other revealed state, action slate,
// first incumbent, supplied query seed, clock and rollout cap all match. This is
// an explicit point-model diagnostic, not the public actor or a Bayesian policy.
const {createHash}=require('node:crypto'),{owner}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs'),{publicLines}=require('../../tools/offline_arena.cjs');
const {decide}=require('../../tools/oracle_teacher_v2.cjs'),{evaluate}=require('./tactics.cjs');
const me=(species,ability,moves,nature,evs)=>({species,ability,moves,nature,evs});
const own=[me('salamence','intimidate',['dracometeor','protect','tailwind'],'Timid',{spe:32,spa:32,hp:2}),me('primarina','liquidvoice',['moonblast','hypervoice','protect'],'Modest',{hp:32,spa:32,def:2})];
const foe=[me('regidrago','dragonsmaw',['dragonenergy','dracometeor','protect'],'Timid',{spe:32,spa:32,hp:2}),me('farigiraf','armortail',['helpinghand','trickroom','psychic','protect'],'Sassy',{hp:32,spa:32,spd:2})];
const ledger={turn:2,pokemon:{own:{salamence:{hp:.85},primarina:{hp:.66}},opponent:{regidrago:{hp:.91},farigiraf:{hp:.79}}}};
const h=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),world=item=>createPosition(owner,{own,opponent:[{...foe[0],item},foe[1]],allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:true}},ledger);
let bs=['','choicescarf'].map(world);try{
 let contexts=bs.map(b=>h([publicLines(b),b.sides[0].activeRequest,arenaLegal(owner,b,0)]));if(new Set(contexts).size!==1)throw Error('not observationally identical');
 const anchor='move 1 1, move 1 1',choices=bs.map(b=>{let q=decide(b,0,arenaLegal(owner,b,0),{actorChoice:anchor,mode:'robust',seed:344519,deadline:performance.now()+3000,maxTransitions:240,maxNativeCalls:480});return {cmd:q.elapsed_ms<3000?q.choice:anchor,controller:q};});
 const all=[...new Set([anchor,...choices.map(x=>x.cmd),'move 2, move 1 1','move 3, move 1 1'])];
 console.log(JSON.stringify({contexts,anchor,choices,check:bs.map(b=>Object.fromEntries(all.map(c=>[c,Array.from({length:16},(_,j)=>evaluate(b,0,c,701891+j*31))])))}));
}finally{bs.forEach(b=>b.destroy());}
