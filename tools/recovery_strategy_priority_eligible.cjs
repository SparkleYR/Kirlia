'use strict';
// Supplemental *opportunity-conditioned* sample: separate from the prospective
// tractable-grid cohort, since small legal grids often occur after priority
// users have fainted. Never pool the two studies. All attempted rosters/seats
// retained, including those with no eligible board from eight trajectories.
const fs=require('node:fs'),crypto=require('node:crypto'),zlib=require('node:zlib');
const {owner,sim,ours,step,rankPairs}=require('./strategy_eval.cjs');
const {usable}=require('./practice_reply_search.cjs');
const {CONTRACT,opportunities,screen,continuation}=require('./recovery_strategy_priority.cjs');
const seeds=[35023,35027,35051,35053,35059,35069,35081,35083];
const styles=['heuristic','defensive','aggressive'],field={allow_mega:{own:true,opponent:true}};
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
function find(row,i){
 const reg=i?[row.team,ours]:[ours,row.team];let positions=0,trajectoryFallback=0;
 for(const [j,seed] of seeds.entries()){
  const teams=reg.map((team,k)=>({name:k===i?'A':'B',team:structuredClone(team)}));
  const b=new sim.Battle({formatid:owner.format().id,seed:[seed,223,317,491],p1:teams[0],p2:teams[1],send(){}});
  try{step(b,reg.map((_,k)=>'team '+(k===i?['3614','1234','1456','2356'][j%4]:j%2?'1256':row.lead||'1234')));
   for(let t=0;!b.ended&&t<80;t++){
    if(b.sides.every(s=>s.requestState==='move')){
     positions++;const op=opportunities(b,i);
     if(op.length)return {b:owner.clone(b),info:{seed,turn:b.turn,opportunities:op},positions,trajectoryFallback};
    }
    step(b,b.sides.map((s,k)=>{
     if(!s.requestState)return null;
     const all=s.requestState==='move'?usable(b,k,field):owner.legal(b,k);
     if(s.requestState!=='move')return all[0];
     const c=rankPairs(b,s,styles[(j+k)%3]).find(x=>all.includes(x.choice))?.choice;
     if(!c)trajectoryFallback++;return c||all[0];
    }));
   }
  }finally{b.destroy();}
 }
 return {b:null,info:null,positions,trajectoryFallback};
}
function run(file,hash,out){
 const raw=fs.readFileSync(file);if(sha(raw)!==hash)throw Error('Panel hash mismatch');const p=JSON.parse(zlib.gunzipSync(raw));
 const fd=fs.openSync(out,'wx'),write=v=>{fs.writeSync(fd,JSON.stringify(v)+'\n');fs.fsyncSync(fd);};
 try{write({contract:CONTRACT,searchSeeds:seeds,rosters:p.rosters.map(r=>r.id),panelSha:hash,sourceSha:sha(fs.readFileSync(__filename))});
 for(const row of p.rosters)for(const i of [0,1]){const {b,...sampled}=find(row,i);if(!b){write({id:row.id,seat:i+1,sampled});continue;}
  try{const sel={};for(const a of (i?['priority','base']:['base','priority']))sel[a]=screen(b,i,a);
   const held=[];for(const [j,s] of CONTRACT.held.entries()){
    const all=usable(b,1-i,field),col=rankPairs(b,b.sides[1-i],styles[j%3]).find(x=>all.includes(x.choice))?.choice||all[0];
    const base=continuation(b,i,sel.base.choice,col,s,j),priority=sel.base.choice===sel.priority.choice?base:continuation(b,i,sel.priority.choice,col,s,j);
    held.push({seed:s,base,priority});
   }
   write({id:row.id,seat:i+1,sampled,sel,held});console.error(row.id,i+1,sel.priority.extraComplete);
  }finally{b.destroy();}
 }
 }finally{fs.closeSync(fd);}
}
if(require.main===module)run(...process.argv.slice(2));module.exports={find,run,seeds};
