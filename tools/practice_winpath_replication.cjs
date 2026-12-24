'use strict';
const fs=require('node:fs'),{game}=require('./practice_winpath_trial.cjs');
const {start}=require('./practice_winpath_bot.cjs');
const bot={start:o=>start(o,require.resolve('./practice_winpath_breadth.cjs'))};
const pool=['recovery-rain','recovery-trickroom','recovery-sand','recovery-commander'];
// Previously unused in the win-path campaign. Fixed before the first match.
const seeds=[62047,63029];
function design(id){if(!pool.includes(id))throw Error('Expected replication roster id');
 return seeds.flatMap((seed,j)=>[0,1].flatMap(seat=>{
  const arms=['actor','broad'];if((j+seat+pool.indexOf(id))%2)arms.reverse();
  return arms.map(arm=>({id,seed,seat,arm,bring:j?'1256':null}));
 }));}
async function main(id,file){const fd=fs.openSync(file,'wx');try{for(const c of design(id)){
 let r;try{r=await game({...c,arm:c.arm==='broad'?'winpath':'actor'},bot);}catch(e){r={error:String(e.stack)};}
 fs.writeSync(fd,JSON.stringify({...c,...r})+'\n');fs.fsyncSync(fd);console.log(id,c.seed,c.seat,c.arm,r.score??r.error);}
 }finally{fs.closeSync(fd);}}
module.exports={pool,seeds,design};
if(require.main===module)main(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
