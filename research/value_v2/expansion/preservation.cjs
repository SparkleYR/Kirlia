'use strict';
// Strictly synthetic decision-sensitive fixture study, privileged equal root grid.
// Discovery sees no future. Never rank actions by the held transition stream.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {runtime,publicLines}=require('../../../tools/offline_arena.cjs');
const {rankPairs}=require('../../../tools/strategy_eval.cjs'),{occupied}=require('../../../tools/practice_terminal_ties.cjs');
const {value}=require('../../../src/python/kirlia/simulator/live-model.cjs'),{command,stream,style}=require('../../../src/python/kirlia/simulator/md_actions.cjs');
const frozen=require('../../../src/python/kirlia/resources/md-manual-actor.json'),{panel}=require('./generate.cjs');
const {make,appendStep}=require('../generate.cjs'),{teacher,predict}=require('./relations.cjs'),{scoreTeacher}=require('../features.cjs'),pilot=require('../checkpoints/teacher.json');
const arms=['native','pilot','expanded'],hash=o=>crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex'),qq=(arr,p)=>[...arr].sort((a,b)=>a-b)[Math.ceil(p*arr.length)-1];
const isLive=m=>m&&m.hp>0&&!m.fainted,guard=new Set(['protect','detect','spikyshield','kingsshield','banefulbunker','silktrap','endure']);
const owner=runtime();
const liveSlots=s=>s.active.map((m,i)=>isLive(m)&&!m.volatiles.commanding?i:null).filter(i=>i!==null);
function eligibility(b,i){
 if(b.ended||!b.sides.every(s=>s.requestState==='move')||b.turn<2)return null;
 const side=b.sides[i],alive=b.sides.map(s=>s.pokemon.filter(isLive).length),slots=liveSlots(side);
 if(slots.length!==2||Math.min(...alive)<2||Math.abs(alive[0]-alive[1])>1)return null;
 const h=slots.map(k=>side.active[k].hp/side.active[k].maxhp),k=h[0]<=h[1]?0:1;
 return h[k]<=.4?{endangeredSlot:slots[k],hp:h[k],alive,turn:b.turn,species:side.active[k].species.name}:null;
}
function agents(n,styles){
 return styles.map((k,i)=>{const r=stream(n*53+113*i+1);return {r,s:style(r),actor:k==='actor'?{policy:frozen,sample:false,decisions:0,changed:0}:null};});
}
function choices(b,ag){
 const w=owner.clone(b);w.prng=new owner.sim.PRNG([809,1831,2039,3877]);
 try{return w.sides.map((s,i)=>{if(!s.requestState)return null;const c=command(w,s,ag[i].r,ag[i].s,s.requestState==='move'?ag[i].actor:null);
  if(!s.choose(c)||!s.isChoiceDone())return 'default';return c;
 });}finally{w.destroy();}
}
function discover(row,i){
 const tries=[];
 for(let a=0;a<3;a++){
  const n=40000+(row.group-96)*16+i*3+a,r=stream(n*23+5),orders=row.teams.map(()=>{const z=[1,2,3,4,5,6];
   for(let k=5;k>0;k--){const j=Math.floor(r()*(k+1));[z[k],z[j]]=[z[j],z[k]];}return 'team '+z.slice(0,4).join('');});
  const b=make(owner,row.teams,n),ag=agents(n,(a+i)%2?['actor','heuristic']:['heuristic','actor']);
  let count=0;try{
   appendStep(b,orders);
   while(!b.ended&&count<300){const eligible=eligibility(b,i);if(eligible)return {root:owner.clone(b),tries:[...tries,{seed:n,turn:b.turn,requests:count}],eligible};
    appendStep(b,choices(b,ag));count++;
   }
   if(!b.ended)throw Error('Discovery censored');tries.push({seed:n,requests:count,noBoard:true});
  }finally{b.destroy();}
 }return {root:null,tries,eligible:null};
}
function tag(b,i,c,k){
 const part=c.split(', ')[k]||'pass',s=b.sides[i],p=part.split(' ');
 if(p[0]!=='move')return {mode:p[0],id:p[0]};const v=b.dex.moves.get(s.activeRequest.active?.[k]?.moves[Number(p[1])-1]?.id);
 if(!v.exists)return {mode:'other',id:'other'};
 const pr=v.priority>0||v.id==='grassyglide'&&b.field.terrain==='grassyterrain';
 return {mode:guard.has(v.id)?'guard':v.category==='Status'?'other':pr&&(v.id!=='fakeout'||s.active[k]?.activeMoveActions===0)?'priority':'attack',id:v.id};
}
function candidates(root,i,k,foe=false){
 const b=owner.clone(root);b.prng=new owner.sim.PRNG([233,977,433,919]);
 try{const legal=owner.legal(b,i),viable=legal.filter(c=>occupied(c,b,i)),allowed=viable.length?viable:legal;
  const ranks=Object.fromEntries(['heuristic','aggressive','defensive'].map(s=>[s,rankPairs(b,b.sides[i],s).map(r=>r.choice).filter(c=>allowed.includes(c))]));
  const pool=[...new Set([...ranks.heuristic,...ranks.aggressive,...ranks.defensive,...allowed])],out=[],max=foe?3:6;
  const add=c=>{if(c&&out.length<max&&!out.includes(c))out.push(c);};
  add(pool[0]);
  if(foe){for(const modes of [['guard'],['priority','switch'],['switch'],['attack']]){
   add(pool.find(c=>!out.includes(c)&&[0,1].some(j=>modes.includes(tag(b,i,c,j).mode))));}
  }else {for(const mode of ['priority','guard','switch','attack'])add(pool.find(c=>tag(b,i,c,k).mode===mode));
   for(const s of ['aggressive','defensive'])add(ranks[s][0]);}
  for(const c of pool)add(c);if(!out.length)throw Error('Empty portfolio');return {legal:legal.length,rows:out,tags:out.map(c=>[tag(b,i,c,0),tag(b,i,c,1)])};
 }finally{b.destroy();}
}
function pay(b,i){if(!b.ended)throw Error('Outcome is censored');return b.winner===b.sides[i].name?1:b.winner?0:.5;}
function search(root,i,rows,cols,model,nativeSlope,storeTape=false){
 const leaf_tape=storeTape?[]:null;
 const start=performance.now(),p={},science={};const timing=Object.fromEntries(arms.map(a=>[a,0]));let transitions=0,norm=0,leaves=0;
 const grid=Object.fromEntries(arms.map(a=>[a,rows.map(()=>cols.map(()=>[]))]));
 for(const [j,c] of rows.entries())for(const [k,r] of cols.entries())for(let t=0;t<2;t++){
  const q=owner.clone(root);q.prng=new owner.sim.PRNG([673,50000+t,179,1117]);try{
   appendStep(q,i?[r,c]:[c,r]);transitions++;for(let z=0;!q.ended&&q.sides.some(s=>s.requestState==='switch')&&z<12;z++){
    appendStep(q,q.sides.map(s=>s.requestState?'default':null));norm++;}
   if(!q.ended&&!q.sides.every(s=>s.requestState==='move'))throw Error('Failed leaf normalization');leaves++;
   const scratch=owner.clone(q);scratch.prng=new owner.sim.PRNG([2003,2707,1277,4877]);
   const cell={j,k,t,outcome:q.ended?pay(q,i):null};
   try{for(const a of arms){
    const base=performance.now();let sc;
    if(q.ended)sc=pay(q,i);else if(a==='native'){cell.native=value(scratch,{own:true,opponent:true})*(i?-1:1);sc=1/(1+Math.exp(-nativeSlope*cell.native));}
    else if(a==='pilot'){cell.pilot=scoreTeacher(pilot,scratch,i);sc=cell.pilot;}else {cell.expanded=teacher(scratch,i);sc=model?predict(model,cell.expanded):.5;}
    timing[a]+=performance.now()-base;grid[a][j][k].push(sc);
   }if(storeTape)leaf_tape.push(cell);}finally{scratch.destroy();}
  }finally{q.destroy();}
 }
 for(const a of arms){const scores=grid[a].map(r=>{const m=r.map(c=>(c[0]+c[1])/2);return .65*m.reduce((x,y)=>x+y,0)/m.length+.35*Math.min(...m);});p[a]=scores.indexOf(Math.max(...scores));science[a]=scores;}
 return {...(storeTape?{leaf_tape}:{}),root_index:p,scores:science,transitions,normalized_replacements:norm,leaves,wall_ms:performance.now()-start,leaf_scoring_ms:timing};
}
function completion(root,i,row,n,style){
 const b=owner.clone(root),prng=[1951,n,1451,1307],steps=[],ag=agents(n,style);b.prng=new owner.sim.PRNG(prng);
 try{while(!b.ended&&steps.length<300){const c=choices(b,ag);if(!steps.length)c[i]=row;appendStep(b,c);steps.push(c);}
  const win=pay(b,i),protocol=hash(publicLines(b)),r=owner.clone(root);r.prng=new owner.sim.PRNG(prng);
  try{for(const c of steps)appendStep(r,c);if(pay(r,i)!==win||hash(publicLines(r))!==protocol)throw Error('Held replay mismatch');}finally{r.destroy();}
  return {outcome:win,held_reply:steps[0][1-i],command_trace:hash(steps),transcript:protocol,requests:steps.length};
 }finally{b.destroy();}
}
function trial(g,i,model,nativeSlope,storeTape=false){
 const d=discover(g,i);if(!d.root)return {group:g.group,seat:i,tries:d.tries,missing:true};
 const b=d.root;try{
  const t=performance.now(),ours=candidates(b,i,d.eligible.endangeredSlot),foes=candidates(b,1-i,0,true);const prep=performance.now()-t;
  const sel=search(b,i,ours.rows,foes.rows,model,nativeSlope,storeTape);
  const held=ours.rows.map(row=>Array.from({length:6},(_,s)=>completion(b,i,row,56000+(g.group-96)*24+i*6+s,[['actor','heuristic'],['heuristic','actor'],['actor','actor'],['heuristic','heuristic'],['actor','heuristic'],['heuristic','actor']][s])));
  for(let s=0;s<6;s++)if(new Set(held.map(r=>r[s].held_reply)).size!==1)throw Error('Replies not matched');
  return {group:g.group,seat:i,tries:d.tries,eligible:d.eligible,ours,foes,common_preparation_ms:prep,selection:sel,held};
 }finally{b.destroy();}
}
function rescore(r,m,tau){
 if(r.missing)return r;
 const scores={},idx={},t0=performance.now();
 for(const a of arms){
  const grid=r.ours.rows.map(()=>r.foes.rows.map(()=>[]));
  for(const cell of r.selection.leaf_tape){
   const v=cell.outcome!==null?cell.outcome:a==='native'?1/(1+Math.exp(-tau*cell.native)):a==='pilot'?cell.pilot:predict(m,cell.expanded);
   grid[cell.j][cell.k].push(v);
  }
  scores[a]=grid.map(rr=>{const cells=rr.map(c=>{if(c.length!==2)throw Error('Incomplete replayed leaf cell');return (c[0]+c[1])/2;});return .65*cells.reduce((x,y)=>x+y,0)/cells.length+.35*Math.min(...cells);});
  idx[a]=scores[a].indexOf(Math.max(...scores[a]));
 }
 const elapsed=performance.now()-t0;
 r.selection.root_index=idx;r.selection.scores=scores;r.selection.readout_ms=elapsed;r.selection.wall_ms+=elapsed;
 delete r.selection.leaf_tape;return r;
}
if(require.main===module&&process.argv[2]==='--prepare'){
 const [a,b,i,n]=process.argv.slice(2),groups=JSON.parse(fs.readFileSync(b)).preservation;
 for(const g of groups)if((g.group-96)%Number(n)===Number(i))for(let k=0;k<2;k++)console.log(JSON.stringify(trial(g,k,null,1,true)));
}else if(require.main===module&&process.argv[2]==='--rescore'){
 const [d,...files]=process.argv.slice(3),m=JSON.parse(fs.readFileSync(path.join(d,'teacher.json'))),tau=JSON.parse(fs.readFileSync(path.join(d,'report.json'))).baseline_slopes.native;
 for(const f of files)for(const str of fs.readFileSync(f,'utf8').trim().split('\n'))if(str)console.log(JSON.stringify(rescore(JSON.parse(str),m,tau)));
}else if(require.main===module){const [dir,manifest,idx,n]=process.argv.slice(2),m=JSON.parse(fs.readFileSync(path.join(dir,'teacher.json'))),rr=JSON.parse(fs.readFileSync(path.join(dir,'report.json'))),data=JSON.parse(fs.readFileSync(manifest));
 if(m.view!=='teacher'||m.names.length!==71||data.preservation.length!==16||!data.preservation.every(g=>g.split==='preservation'))throw Error('Wrong frozen development gate');
 for(const g of data.preservation)if((g.group-96)%Number(n)===Number(idx))for(let i=0;i<2;i++)console.log(JSON.stringify(trial(g,i,m,rr.baseline_slopes.native)));
}
module.exports={eligibility,candidates,search,completion,trial,rescore};
