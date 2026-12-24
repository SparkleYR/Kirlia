'use strict';
// Use the existing no-input watch folder, fresh filename and seeded event
// draw. Only the explicitly selected offline controller differs.
const {select,explicitSeed}=require('./recovery_watch.cjs');
const {parse,run}=require('./offline_arena.cjs');
function watch(seed){
 const args=select('watch',undefined,new Date(),seed).map(v=>v==='--actor'?'--guard-challenger':v);
 return run(parse(args),{print:s=>console.log(s)});
}
if(require.main===module){
 Promise.resolve().then(()=>{
  if(process.argv.length>3)throw Error('Expected at most one offline practice seed');
  return watch(explicitSeed(process.argv[2]??process.env.KIRLIA_PRACTICE_SEED));
 }).catch(e=>{console.error(e.message);process.exitCode=1;});
}
module.exports={watch};
