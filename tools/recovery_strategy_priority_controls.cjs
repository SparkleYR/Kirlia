'use strict';
// Orthogonal constructed controls; these eight v3 boards are intentionally NOT
// held-out evidence. Each mirrored native fixture is independently evaluated.
const fs=require('node:fs'),crypto=require('node:crypto');
const {cases}=require('./priority_v3_trial.cjs'),{make}=require('./endgame_guidance.cjs');
const {owner,rankPairs}=require('./strategy_eval.cjs');
const {usable}=require('./practice_reply_search.cjs');
const {CONTRACT,opportunities,screen,exhaustive,continuation}=require('./recovery_strategy_priority.cjs');
function run(out){
 const fd=fs.openSync(out,'wx'),write=v=>{fs.writeSync(fd,JSON.stringify(v)+'\n');fs.fsyncSync(fd);};
 try{write({contract:CONTRACT,rosters:cases.map(f=>f.id),kind:'constructed-v3-controls',sourceSha:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')});
 for(const f of cases)for(const seat of [1,2]){
  const i=seat-1,b=make(f,seat);
  try{const sel={};for(const a of (i?['priority','base']:['base','priority']))sel[a]=screen(b,i,a);
   const audit=exhaustive(b,i,sel.base),held=[];
   for(const [j,s] of CONTRACT.held.entries()){
    const all=usable(b,1-i,{allow_mega:{own:true,opponent:true}}),style=['heuristic','aggressive','defensive'][j%3];
    const col=rankPairs(b,b.sides[1-i],style).find(x=>all.includes(x.choice))?.choice||all[0];
    const base=continuation(b,i,sel.base.choice,col,s,j),priority=sel.base.choice===sel.priority.choice?base:continuation(b,i,sel.priority.choice,col,s,j);
    held.push({seed:s,base,priority});
   }
   write({id:f.id,seat,sampled:{info:{opportunities:opportunities(b,i)}},sel,audit,held});
  }finally{b.destroy();}
 }
 }finally{fs.closeSync(fd);}
}
module.exports={run};if(require.main===module)run(process.argv[2]);
