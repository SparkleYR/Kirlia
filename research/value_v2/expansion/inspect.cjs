'use strict';
// Offline synthetic diagnostics only. Run from Kirlia root with archived models.
const fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {runtime,publicLines}=require('../../../tools/offline_arena.cjs'),base=require('../generate.cjs'),{teacher,student,predict,ownView}=require('./relations.cjs');
const [dir,manifest]=process.argv.slice(2);if(!dir||!manifest)throw Error('Usage: node research/value_v2/expansion/inspect.cjs MODELS_DIR MANIFEST.json');
const owner=runtime(),meta=JSON.parse(fs.readFileSync(manifest)),tm=JSON.parse(fs.readFileSync(path.join(dir,'teacher.json'))),sm=JSON.parse(fs.readFileSync(path.join(dir,'student.json')));
const cost={teacher:[],student:[],linear:[]},reports=[];
function measure(k,fn){const t=performance.now(),v=fn();cost[k].push(performance.now()-t);return v;}
for(const gi of [0,15,31,47]){
 const row=meta.groups.find(m=>m.group===gi);if(!row||row.split!=='train')throw Error('Training-only fixture expected');const d=base.run(owner,row,1,meta.cfg),teams=[...row.teams].reverse(),b=base.make(owner,teams,d.seed),points=[];
 try{for(const cmds of d.steps){
  if(b.sides.every(s=>s.requestState==='move')){
   const lines=publicLines(b);
   for(let i=0;i<2;i++){let pt,ps;const x=teacher(b,i);
    for(let k=0;k<8;k++){pt=measure('teacher',()=>predict(tm,teacher(b,i)));ps=measure('student',()=>predict(sm,student(b.dex,lines,ownView(b.sides[i]),teams[i],i)));
     measure('linear',()=>predict(tm,x));}
    points.push({turn:b.turn,seat:i+1,p_teacher:pt,p_student:ps});
   }
  }base.appendStep(b,cmds);}
 }finally{b.destroy();}
 reports.push({group:gi,seed:d.seed,outcome:d.winner,points});
}
const times=Object.fromEntries(Object.entries(cost).map(([n,rows])=>{rows.sort((a,b)=>a-b);return [n,{calls:rows.length,p50_ms:rows[Math.ceil(.5*rows.length)-1],p95_ms:rows[Math.ceil(.95*rows.length)-1]}];}));
console.log(JSON.stringify({scope:'Warm CPU 4 fixed synthetic training fixtures. Clock excludes simulator construction, search, capture, forecasting, and publicLines() extraction. Student includes own declassification and spectator prefix reduction. Not GPU or entire recommender latency.',times,reports},null,2));
