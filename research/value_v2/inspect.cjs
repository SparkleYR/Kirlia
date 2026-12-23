'use strict';
// Research-only CLI on a generated fixture. A decision probability is conditional
// on the observed board and synthetic continuation policy, never a claim one move wins.
const fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {runtime,publicLines}=require('../../tools/offline_arena.cjs');
const {make,run,panel,appendStep}=require('./generate.cjs');
const {scoreTeacher,scoreStudent,declassifyOwn,publicView,score,teacherVector}=require('./features.cjs');
function inspect(dir,g=55,j=0,repetitions=1){
 const teacher=JSON.parse(fs.readFileSync(path.join(dir,'teacher.json'))),student=JSON.parse(fs.readFileSync(path.join(dir,'student.json')));
 const owner=runtime(),groups=panel(owner);if(!groups[g]||!Number.isInteger(j)||j<0||j>=12||!Number.isInteger(repetitions)||repetitions<=0||repetitions>200)throw Error('Invalid synthetic fixture or repetitions');
 const data=run(owner,groups[g],j),teams=j%2?[...groups[g].teams].reverse():groups[g].teams;
 const wh={teacher:[],student:[],linear:[]};const measure=(id,fn)=>{const t=performance.now();const v=fn();wh[id].push(performance.now()-t);return v;};const rows=[];
 const b=make(owner,teams,data.seed);
 try{
 for(const commands of data.steps){
  if(b.sides.every(s=>s.requestState==='move')){
   const prefix=publicLines(b),turn=b.turn;
   for(let i=0;i<2;i++){
    const x=teacherVector(b,i);let oracle,publicP,reason;
    for(let k=0;k<repetitions;k++){
     oracle=measure('teacher',()=>scoreTeacher(teacher,b,i));measure('linear',()=>score(teacher,x));
     try{publicP=measure('student',()=>scoreStudent(student,b.dex,publicView(b.dex,prefix,declassifyOwn(b.sides[i]),teams[i],i)));}
     catch(e){if(!String(e.message).startsWith('Unresolved public')&&!String(e.message).startsWith('Cannot represent opposing'))throw e;reason=e.message;break;}
    }
    rows.push({turn,seat:i+1,teacher:oracle,student:publicP??null,...(reason?{reason}:{})});
   }
  }
  appendStep(b,commands);
 }
 if(!b.ended||b.winner!==(data.winner===1?'A':data.winner===0?'B':''))throw Error('Inspection replay differs');
 const latency=Object.fromEntries(Object.entries(wh).map(([n,arr])=>{arr.sort((a,b)=>a-b);return [n,{calls:arr.length,p50_ms:arr[Math.ceil(.5*arr.length)-1],p95_ms:arr[Math.ceil(.95*arr.length)-1]}];}));
 return {fixture:{group:g,repeat:j,turns:b.turn,outcome_p1:data.winner},calibration_only:true,latency_note:'Warm single-process CPU feature+score timing; student includes spectator-prefix reduction and own snapshot, excludes simulator construction, capture, search, and deadline availability. Linear: dot product after encoding.',latency,rows};
 }finally{b.destroy();}
}
module.exports={inspect};
if(require.main===module){
 const [models,g,j,n]=process.argv.slice(2);if(!models)throw Error('Usage: node research/value_v2/inspect.cjs MODELS_DIR [GROUP] [REPEAT] [TIMING_REPETITIONS]');
 console.log(JSON.stringify(inspect(models,g===undefined?55:Number(g),j===undefined?0:Number(j),n===undefined?1:Number(n)),null,2));
}
