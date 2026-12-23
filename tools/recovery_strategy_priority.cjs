'use strict';
// Closed offline native-state diagnostic, not a player-facing policy or forecast.
const fs=require('node:fs'),crypto=require('node:crypto'),zlib=require('node:zlib');
const {performance}=require('node:perf_hooks');
const {owner,sim,ours,step,rankPairs}=require('./strategy_eval.cjs');
const {usable,classes}=require('./practice_reply_search.cjs');
const {priority,details}=require('./priority_v3_policy.cjs');
const {value}=require('../src/python/kirlia/simulator/live-model.cjs');
const CONTRACT=Object.freeze({seeds:[34019,34031],held:[57203,57221,57223,57241],screen:[47017,47041],deadline:3000,transitionCap:240,exhaustiveCells:625,depth:60,ownOrder:'3614'});
const field={allow_mega:{own:true,opponent:true}},styles=['heuristic','aggressive','defensive'];
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const rng=x=>[x%65536,(73*x)%65536,617,(17*x)%65536];
const hp=m=>m.hp/m.maxhp;
const legal=(b,i)=>usable(b,i,field);
function ranked(b,i,style='heuristic',choices=legal(b,i)){const set=new Set(choices);return rankPairs(b,b.sides[i],style).map(r=>r.choice).filter(c=>set.has(c));}
function nextCommand(b,i,style,telemetry){
 const s=b.sides[i];if(!s.requestState)return null;
 const all=s.requestState==='move'?legal(b,i):owner.legal(b,i);
 if(!all.length)throw Error('No legal command');
 if(s.requestState==='move'){
  const c=ranked(b,i,style,all)[0];if(c)return c;
  telemetry.fallback++;
 }
 return all[0];
}
function opportunities(b,i){
 return b.sides[i].active.flatMap((m,slot)=>!m||m.fainted||hp(m)>.35?[]:
  b.sides[1-i].active.flatMap((f,j)=>!f||f.fainted||hp(f)>.40?[]:
   m.moveSlots.flatMap(x=>x.pp>0&&x.id!=='fakeout'&&priority(b,m,b.dex.moves.get(x.id),f)?[{slot,target:j,move:x.id}]:[])));
}
function sample(row,i){
 // First threshold board; otherwise closest threshold. Sampling sees HP and legal counts only, never outcomes of candidate moves.
 let chosen=null,best=Infinity,info=null,positions=0,tele={fallback:0};
 const reg=i?[row.team,ours]:[ours,row.team];
 try{for(const [j,s] of CONTRACT.seeds.entries()){
  const teams=reg.map((team,k)=>({name:k===i?'A':'B',team:structuredClone(team)}));
  const b=new sim.Battle({formatid:owner.format().id,seed:rng(s),p1:teams[0],p2:teams[1],send(){}});
  try{
   step(b,reg.map((_,k)=>'team '+(k===i?CONTRACT.ownOrder:j?'1256':row.lead||'1234')));
   for(let t=0;!b.ended&&t<80;t++){
    if(b.sides.every(s=>s.requestState==='move')){
     positions++;
     const op=opportunities(b,i),n=owner.legal(b,i).length*owner.legal(b,1-i).length;
     const m=b.sides[i].active.filter(x=>x&&!x.fainted),f=b.sides[1-i].active.filter(x=>x&&!x.fainted);
     const distance=(op.length?0:1)+Math.max(0,Math.min(...m.map(hp))-.35)+Math.max(0,Math.min(...f.map(hp))-.4);
     const score=distance+(n>CONTRACT.exhaustiveCells?2:0);
     if(score<best){chosen?.destroy();chosen=owner.clone(b);best=score;info={seed:s,turn:b.turn,opportunities:op,rawCells:n};}
     if(score===0)break;
    }
    step(b,b.sides.map((_,k)=>nextCommand(b,k,styles[(j+k)%styles.length],tele)));
   }
  }finally{b.destroy();}
  if(best===0)break;
 }
 return {b:chosen,info,positions,trajectoryFallback:tele.fallback};
 }catch(e){chosen?.destroy();throw e;}
}
function portfolio(b,i,all){
 const rank=ranked(b,i,'heuristic',all),out=[];
 const add=c=>{if(c&&!out.includes(c)&&out.length<5)out.push(c);};
 add(rank[0]);
 for(const tag of ['fresh-fakeout','guard','positioning','priority'])add(rank.find(c=>classes(b,i,c).has(tag)));
 for(const c of [...rank,...all])add(c);
 return out;
}
function screen(b,i,mode){
 const start=performance.now(),all=legal(b,i),rank=ranked(b,i,'heuristic',all),rows=[...new Set([...rank,...all])].slice(0,3),cols=portfolio(b,1-i,legal(b,1-i)),inc=rows[0];
 const firstMs=performance.now()-start,opp=opportunities(b,i);
 const isExtra=c=>details(b,i,c).some(a=>a.move&&a.target_side==='foe'&&opp.some(x=>x.slot===a.slot&&x.move===a.move&&b.sides[1-i].active[x.target]?.species.id===a.target));
 const extra=mode==='priority'?rank.find(c=>!rows.includes(c)&&isExtra(c)):null;
 let choice=inc,complete=false,extraComplete=false,calls=0,cutoff=false;const scores=new Map();
 const cap=()=>performance.now()-start>=CONTRACT.deadline||calls>=CONTRACT.transitionCap;
 const evalRow=c=>{const vals=[];for(const col of cols)for(const s of CONTRACT.screen){if(cap())return null;
  b.prng=new sim.PRNG(rng(s));const n=owner.advanceBattle(b,i?[col,c]:[c,col]);calls++;
  try{vals.push(value(n,{own:true,opponent:true})*(i?-1:1));}finally{n.destroy();}
 }return cap()?null:{mean:vals.reduce((a,x)=>a+x,0)/vals.length,worst:Math.min(...vals)};};
 const utility=x=>.65*x.mean+.35*x.worst;
 for(const c of rows){const x=evalRow(c);if(!x){cutoff=true;break;}scores.set(c,x);}
 if(scores.size===rows.length){complete=true;choice=rows.reduce((a,c)=>utility(scores.get(c))>utility(scores.get(a))?c:a);
  if(extra){const x=evalRow(extra);extraComplete=!!x;if(x&&utility(x)>utility(scores.get(choice))+1e-9&&x.worst>=scores.get(choice).worst)choice=extra;else if(!x)cutoff=true;}}
 return {choice,firstMs,totalMs:performance.now()-start,rows,cols,extra,complete,extraComplete,calls,cutoff,fallback:!rank.length};
}
function exhaustive(b,i,d){
 // Raw enumerator, including moves our usable filter considers unproductive. One held RNG, not a winning probability.
 const rows=owner.legal(b,i),cols=owner.legal(b,1-i);const count=rows.length*cols.length;
 if(count>CONTRACT.exhaustiveCells)return {count,complete:false};
 let best=-Infinity,retained=-Infinity,worst=Infinity,worstKept=Infinity;
 for(const c of rows){let sum=0,min=Infinity;for(const col of cols){
  b.prng=new sim.PRNG(rng(58027));const n=owner.advanceBattle(b,i?[col,c]:[c,col]);
  let v;try{v=value(n,{own:true,opponent:true})*(i?-1:1);}finally{n.destroy();}
  sum+=v;min=Math.min(min,v);
  if(c===d.choice){worst=Math.min(worst,v);if(d.cols.includes(col))worstKept=Math.min(worstKept,v);}
 }
 const score=.65*sum/cols.length+.35*min;best=Math.max(best,score);if(d.rows.includes(c))retained=Math.max(retained,score);
 }
 return {count,complete:true,best,retained,keptOptimal:retained>=best-1e-9,keptWorst:worstKept<=worst+1e-9};
}
function continuation(root,i,c,col,seed,j){
 const b=owner.clone(root),tele={fallback:0};try{b.prng=new sim.PRNG(rng(seed));step(b,i?[col,c]:[c,col]);let k=0;
  while(!b.ended&&k++<CONTRACT.depth)step(b,b.sides.map((_,n)=>nextCommand(b,n,n===i?'heuristic':styles[j%3],tele)));
  return {score:b.ended?b.winner===b.sides[i].name?1:b.winner?0:.5:null,turn:b.turn,fallback:tele.fallback};
 }finally{b.destroy();}
}
function run(file,hash,out){
 const raw=fs.readFileSync(file);if(sha(raw)!==hash)throw Error('Panel hash mismatch');
 const p=JSON.parse(file.endsWith('.gz')?zlib.gunzipSync(raw):raw),rosters=p.rosters;
 const fd=fs.openSync(out,'wx');const write=v=>{fs.writeSync(fd,JSON.stringify(v)+'\n');fs.fsyncSync(fd);};
 try{write({contract:CONTRACT,panelSha:hash,rosters:rosters.map(r=>r.id),sourceSha:sha(fs.readFileSync(__filename))});
 for(const row of rosters)for(const i of [0,1]){const {b,...sampled}=sample(row,i);
  if(!b){write({id:row.id,seat:i+1,sampled,error:'no decision board'});continue;}
  try{const sel={};for(const mode of (i?['priority','base']:['base','priority']))sel[mode]=screen(b,i,mode);
   const audit=exhaustive(b,i,sel.base),held=[];
   for(const [j,s] of CONTRACT.held.entries()){
    const col=ranked(b,1-i,styles[j%3])[0]||legal(b,1-i)[0],same=sel.base.choice===sel.priority.choice;
    const base=continuation(b,i,sel.base.choice,col,s,j),priority=same?base:continuation(b,i,sel.priority.choice,col,s,j);
    held.push({seed:s,base,priority});
   }
   write({id:row.id,seat:i+1,sampled,sel,audit,held});console.error(row.id,i+1,sel.base.choice===sel.priority.choice,audit.complete);
  }finally{b.destroy();}
 }
 }finally{fs.closeSync(fd);}
}
module.exports={CONTRACT,opportunities,sample,screen,exhaustive,continuation,run};
if(require.main===module){try{run(...process.argv.slice(2));}catch(e){console.error(e);process.exitCode=1;}}
