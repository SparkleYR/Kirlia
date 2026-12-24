'use strict';
// Audit/oracle process: never imported by the spectator engine; freeze prefix BEFORE choosing commands.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),{createHash}=require('node:crypto');
const {owner,sim,ours,step}=require('../../tools/strategy_eval.cjs'),{fill}=require('../../tools/tournament_panel.cjs');
const {board,ruleCmd,publicLines}=require('../../tools/offline_arena.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const lock=require(process.env.KIRLIA_HOLDOUT==='replica'?'./replica.json':'./seal.json'),sha=x=>createHash('sha256').update(x).digest('hex'),ID=sim.toID;
function read(file){const b=fs.readFileSync(file);if(sha(b)!==lock.panel_sha256)throw Error('panel hash');return JSON.parse(b);}
function impute(m){return fill({id:m.species,attacks:m.moves,ability:m.ability,item:m.item,nature:m.nature});}
function play(c,rows){
 const opp=rows[c.r].team.map(impute),teams=c.seat?[opp,ours]:[ours,opp],b=new sim.Battle({formatid:owner.format().id,seed:[717,c.seed,991,(c.seed*71)%65536],p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])},send(){}});
 for(const t of teams)if(!owner.team(t).valid)throw Error(JSON.stringify(owner.team(t).problems));
 const cases=[],steps=[],seen=new Set();
 try{
 while(!b.ended&&steps.length<lock.limit){
  const is=b.sides.map(s=>s.requestState),pub=publicLines(b),turn=b.turn;
  const record=is[c.seat]==='move'&&lock.checkTurns.includes(turn)&&!seen.has(turn);
  const before=record?{publicLines:pub,seat:c.seat,ownRegistration:ours,ownRequest:structuredClone(b.sides[c.seat].activeRequest)}:null;
  if(record)seen.add(turn);
  const cmd=is.map((k,i)=>{
   if(!k)return null;
   if(k==='teampreview')return 'team '+(i===c.seat?lock.ownOrders[c.order]:lock.oppOrders[c.order]);
   // enumerate on discarded, fixed-RNG clone; never perturb actual damage rolls when looking at the menu
   const probe=owner.clone(b);probe.prng=new sim.PRNG([321,32,20,111]);
   try{const legal=arenaLegal(owner,probe,i),ch=ruleCmd(probe,i,legal,board(pub));if(!legal.includes(ch))throw Error('illegal policy');return ch;}
   finally{probe.destroy();}
  });
  const truth={velocity:[],hits:[]};let impact=false;
  const original=b.actions.getDamage,origUse=b.actions.useMove;
  if(record){
   b.actions.useMove=function(m,p,opts){
    const alreadyChanged=impact,hp=p.hp,sp=p.getStat('spe'),slot=p.side.id+'ab'[p.position],ownSpeeds=b.sides[c.seat].active.filter(q=>q&&!q.fainted&&!q.volatiles.commanding).map(q=>({form:q.species.id,sp:q.getStat('spe')}));
    const out=origUse.call(this,m,p,opts);
    if(!opts?.sourceEffect)truth.velocity.push({side:p.side.n,slot,form:p.species.id,move:ID(m.id||m),sp,ownSpeeds,beforeEarlierMove:!alreadyChanged,hp,trickroom:!!b.field.pseudoWeather.trickroom});
    impact=true;return out;
   };
   b.actions.getDamage=function(src,target,m,...rest){
    const val=original.call(this,src,target,m,...rest),mv=typeof m==='string'?b.dex.moves.get(m):m;
    if(typeof val==='number'&&src.side.n!==target.side.n&&mv?.category!=='Status'&&mv?.id){
     truth.hits.push({actor:src.species.id,target:target.species.id,side:src.side.n,move:mv.id,pct:100*val/target.maxhp,critical:!!target.getMoveHitData(mv).crit,multi:!!mv.multihit,help:!!src.volatiles.helpinghand,beforeEarlierMove:!impact});
    }
    return val;
   };
  }
  try{step(b,cmd);}finally{if(record){b.actions.getDamage=original;b.actions.useMove=origUse;}}
  steps.push(cmd);
  if(record){
   const suffix=publicLines(b).slice(pub.length),forms=[],moves=[];
   for(const line of suffix){const f=line.split('|'),slot=f[2]?.split(':')[0];if(!slot?.startsWith('p'+(2-c.seat)))continue;
    if(f[1]==='detailschange'&&b.dex.species.get(f[3]?.split(',')[0]).isMega)forms.push({slot,form:ID(f[3].split(',')[0])});
    if(f[1]==='move'&&!f.slice(5).some(x=>x.startsWith('[from]')))moves.push({slot,move:ID(f[3])});
   }
   cases.push({turn,before,truth:{...truth,forms,moves}});
  }
 }
 if(!b.ended)throw Error('censored '+JSON.stringify(c));return {c,outcome:b.winner||'draw',turns:b.turn,steps,cases,public_end_sha256:sha(JSON.stringify(publicLines(b)))};
 }finally{b.destroy();}
}
function grid(){return lock.pastes.flatMap((_,r)=>lock.seed.flatMap(seed=>lock.ownOrders.flatMap((_,order)=>lock.seats.map(seat=>({r,seed,order,seat})))));}
if(require.main===module){
 const [p,out]=process.argv.slice(2),rows=read(p);if(owner.runtime.revision!==lock.native)throw Error('native revision');
 const games=grid().map(c=>play(c,rows));fs.writeFileSync(out,z.gzipSync(JSON.stringify(games)));console.log('native games',games.length,'prefixes',games.flatMap(x=>x.cases).length);
}
module.exports={play,read,grid,sha,impute};
