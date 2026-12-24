'use strict';
// Replication only: two previously seen high-placing event registrations,
// both physical seats, a fixed fresh seed per registration, same bring and
// budget per pair. Never substitute reruns for a first-attempt error.
const {game}=require('./practice_winpath_trial.cjs'),bot=require('./practice_guard_terminal.cjs');
const rows=[
 {id:'recovery-top-2',seed:43661,bring:'1256'},
 {id:'recovery-top-5',seed:51043,bring:'1423'}
];
async function main(){
 for(const [j,row] of rows.entries())for(const seat of [0,1]){
  const order=(seat+j)%2?['winpath','actor']:['actor','winpath'];
  for(const arm of order){
   const config={...row,seat,arm};
   try{console.log(JSON.stringify({...config,...await game(config,bot)}));}
   catch(e){console.log(JSON.stringify({...config,error:String(e.stack)}));process.exitCode=1;}
  }
 }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
