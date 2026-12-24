'use strict';
// Independently generated offline synthetic episodes. Decisions see scratch clones, never future commands.
const fs=require('fs'),path=require('path'),{performance}=require('node:perf_hooks'),crypto=require('crypto');
const {owner,step}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{publicLines,previewCmd,ruleCmd,board}=require('../../tools/offline_arena.cjs');
const stock=require('../../tools/recovery_slot_remap_bot.cjs'),oracle=require('../../tools/oracle_teacher_v2.cjs'),{create,context}=require('../teacher-transfer-v1/generate.cjs');
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
async function prefix(g,out){
 const b=create(g.teams,g.seed),bots=[],steps=[],selected=[],bySeat=[0,0],metrics={generic:0,eligible:0,guard_abstain:0};let err=null,transcript=null,win=null;
 try{
  for(let i=0;i<2;i++)bots.push(await stock.start({'bot-side':i?'opponent':'trainer'}));
  while(!b.ended&&steps.length<180){
   const cs=[null,null],pending=b.sides.map(s=>s.requestState||''),pub=board(publicLines(b)),before=sha(b.toJSON());
   for(let i=0;i<2;i++)if(pending[i]){
    const v=owner.clone(b);v.prng=new owner.sim.PRNG([121,1591,631,1201]);try{
     const legal=arenaLegal(owner,v,i),ph=pending[i];
     cs[i]=ph==='teampreview'?previewCmd(v,i,pub):ph==='switch'?ruleCmd(v,i,legal,pub):await bots[i].choose(v,g.teams,steps.length,performance.now(),legal);
     if(!legal.includes(cs[i]))throw Error('Nonlegal incumbent');if(ph!=='move'||pending[1-i]!=='move'||legal.length<2)continue;
     if(bots[i].journal.at(-1).generic_fallback){metrics.generic++;continue;}
     if(!oracle.snapshot(v)){metrics.guard_abstain++;continue;}metrics.eligible++;
     if(!bySeat[i]||(bySeat[i]===1&&b.turn>=4&&!selected.some(x=>x.seat===i&&x.turn===b.turn))){
      const d=context(v,i,g.teams[i]);bySeat[i]++;selected.push({rev:steps.length,turn:b.turn,seat:i,actor:cs[i],context_sha:d.digest,nlegal:legal.length});
     }
    }finally{v.destroy();}
   }
   if(before!==sha(b.toJSON()))throw Error('Authoritative state mutation');step(b,cs);steps.push(cs);
  }
  if(!b.ended)throw Error('Phase cap');transcript=sha(publicLines(b));win=b.winner;
  const r=create(g.teams,g.seed);try{for(const pair of steps)step(r,pair);if(!r.ended||r.winner!==win||sha(publicLines(r))!==transcript)throw Error('Native replay mismatch');}finally{r.destroy();}
 }catch(e){err=e.stack;}finally{b.destroy();await Promise.all(bots.map(x=>x.close()));}
 const o={id:g.id,split:g.split,prefix_ok:!err,error:err,steps,selected:err?[]:selected,transcript,winner:win,metrics};fs.writeFileSync(path.join(out,'prefix-'+g.id+'.json'),JSON.stringify(o),{flag:'wx'});return {g:g.id,ok:!err,positions:o.selected.length,error:err};
}
module.exports={prefix};
if(require.main===module){const [file,dir,i,n]=process.argv.slice(2);(async()=>{for(const g of JSON.parse(fs.readFileSync(file)).groups)if(g.id%Number(n)===Number(i))console.log(JSON.stringify(await prefix(g,dir)));})().catch(e=>{console.error(e);process.exitCode=1;});}
