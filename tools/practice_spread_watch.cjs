'use strict';
// Opt-in watchable local arena only; no capture source or live client.
const {select,explicitSeed}=require('./recovery_watch.cjs');
const {run,parse}=require('./offline_arena.cjs');
const {start}=require('./recovery_slot_remap_bot.cjs');
const {selectReserve}=require('./practice_spread_reserve.cjs');
async function watch(seed){
 return run(parse(select('watch',undefined,new Date(),seed)),{
  startModel:o=>start(o,{reserve:selectReserve,deliveryMarginMs:15}),print:s=>console.log(s)});
}
if(require.main===module){
 Promise.resolve().then(()=>{if(process.argv.length>3)throw Error('Usage: node tools/practice_spread_watch.cjs [seed]');
  return watch(explicitSeed(process.argv[2]??process.env.KIRLIA_PRACTICE_SEED));
 }).catch(e=>{console.error(e.message);process.exitCode=1;});
}
module.exports={watch};
