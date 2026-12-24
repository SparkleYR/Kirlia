'use strict';
// Explicit experiment only; plain watch and existing survival mode are unchanged.
const {select,explicitSeed}=require('./recovery_watch.cjs');
const {run,parse}=require('./offline_arena.cjs');
const {start}=require('./practice_survival_bot.cjs');
async function watch(seed){
 const args=select('survival',undefined,new Date(),seed);
 return run(parse(args),{startModel:o=>start(o,{entryRisk:true}),print:s=>console.log(s)});
}
if(require.main===module){
 const args=process.argv.slice(2);
 if(args.length>1){console.error('Usage: node tools/practice_switch_watch.cjs [seed]');process.exitCode=1;}
 else {Promise.resolve().then(()=>watch(explicitSeed(args[0]??process.env.KIRLIA_PRACTICE_SEED))).catch(err=>{console.error(err.message);process.exitCode=1;});}
}
module.exports={watch};
