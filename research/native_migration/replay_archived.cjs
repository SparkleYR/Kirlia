'use strict';
// Hold fixed commands from the historical native synthetic campaign to isolate
// mechanics changes, NOT new policy strength. If public phase diverges, stop
// rather than inventing a new opponent/agent action. Old result remains intact.
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path'),crypto=require('node:crypto');
const {load,OLD,CANDIDATE,FORMAT}=require('./runtime.cjs');
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function replay(owner,r,teams,root){
 const c=r.c,b=new owner.sim.Battle({formatid:FORMAT,seed:[381,c.seed,1903,c.seed*787%65536],send(){},p1:{name:c.seat?'Reference':'Practice',team:structuredClone(teams[0])},p2:{name:c.seat?'Practice':'Reference',team:structuredClone(teams[1])}});
 const pub=()=>require(path.resolve(root,'dist/sim/battle.js')).extractChannelMessages(b.log.join('\n'),[0])[0].filter(l=>l&&l!=='|'&&!l.startsWith('|t:|'));
 const states=[],statesPublic=[],hits=[],orig=b.actions.getDamage;
 b.actions.getDamage=function(src,t,mv,...args){const a=orig.call(this,src,t,mv,...args);
  if(t.species.id==='dondozo'&&t.volatiles.commanded&&t.side.active.some(p=>p?.volatiles.commanding)&&typeof a==='number'&&mv?.id&&src.side!==t.side)hits.push({step:states.length,turn:b.turn,move:mv.id,amount:a,spread:!!mv.spreadHit});return a;};
 try{
  for(const [step,s] of r.steps.entries()){
   if(b.ended||JSON.stringify(s.phase)!==JSON.stringify(b.sides.map(x=>x.requestState||'')))return {status:'phase-diverged',step,states,statesPublic,hits,hash:sha(pub()),ends:b.ended,winner:b.winner,turn:b.turn};
   for(const [i,x] of s.cmds.entries())if(x&&!b.choose('p'+(i+1),x))return {status:'command-invalid',step,states,statesPublic,hits,turn:b.turn,hash:sha(pub())};
   states.push(sha(pub()));statesPublic.push(pub());
  }
  return {status:b.ended?'complete':'still-playing',step:states.length,states,statesPublic,hits,hash:sha(pub()),winner:b.winner,turn:b.turn};
 }finally{b.destroy();}
}
const [oldPath,nextPath,lab]=process.argv.slice(2),old=load(oldPath,OLD),next=load(nextPath,CANDIDATE);
const panel=JSON.parse(fs.readFileSync(path.join(lab,'research/terminal_race/panel.json'))),game=JSON.parse(z.gunzipSync(fs.readFileSync(path.join(lab,'research/terminal_race/dev-evidence.json.gz'))));
const home=old.sim.Teams.import(require('../../src/python/kirlia/resources/md-practice.json').paste);
const rows=[];
for(const r of game){
 const opp=panel.rosters[r.c.r].team,capable=opp.some(q=>q.species==='Dondozo')&&opp.some(q=>q.species.startsWith('Tatsugiri')&&q.ability==='Commander');
 if(!capable)continue;
 const teams=r.c.seat?[opp,home]:[home,opp],a=replay(old,r,teams,oldPath),b=replay(next,r,teams,nextPath);
 if(a.status!=='complete'||a.hash!==r.terminal.hash||a.winner!==r.terminal.winner)throw Error('Old historical replay did not verify');
 const divergence=a.states.findIndex((x,i)=>x!==b.states[i]);const av=a.statesPublic[divergence],bv=b.statesPublic[divergence];const li=av&&bv?av.findIndex((x,i)=>x!==bv[i]):-1;rows.push({difference:li>=0?{old:av.slice(li,li+4),new:bv.slice(li,li+4)}:null,c:r.c,oldWinner:a.winner,oldTurns:a.turn,firstPublicDivergence:divergence,oldCommittedHostHits:a.hits,newCommittedHostHits:b.hits,newStatus:b.status,newWinner:b.winner,newTurns:b.turn,newStep:b.step});
}
console.log(JSON.stringify({total:game.length,capableRows:rows.length,rows},null,2));
