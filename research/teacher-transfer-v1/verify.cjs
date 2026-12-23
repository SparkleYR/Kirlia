'use strict';
// Verify data provenance and strict separation without replaying expensive label rollouts.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {owner}=require('../../tools/strategy_eval.cjs'),{publicLines}=require('../../tools/offline_arena.cjs');
const {cfg,replay,context,summarize}=require('./generate.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),required=(x,m)=>{if(!x)throw Error(m);};
function verify(mf,dir){
 const plan=JSON.parse(fs.readFileSync(mf)),rows=[],problems=[],all=fs.readdirSync(dir);let complete=0;
 for(const group of plan.groups){
  const p=JSON.parse(fs.readFileSync(path.join(dir,'prefix-'+group.id+'.json')));required(p.prefix_ok,'prefix source error');
  const done=replay(group.teams,group.seed,p.steps);required(done?.ended,'incomplete prefix source');done.destroy();complete++;
  for(const cell of p.selected){const id=group.id+'-'+cell.seat+'-'+cell.rev,fn='public-'+id+'.json',rn='oracle-'+id+'.json';
   if(!all.includes(fn)||!all.includes(rn)){problems.push(id);continue;}
   const a=JSON.parse(fs.readFileSync(path.join(dir,fn))),z=JSON.parse(fs.readFileSync(path.join(dir,rn))),prefix=p.steps.slice(0,cell.rev);
   required(a.id===id&&z.id===id&&a.split===group.split&&eq(z.episode_prefix,prefix),'corpus linkage');
   const b=replay(group.teams,group.seed,prefix);required(b&&!b.ended,'base context replay');
   try{
    const d=context(b,cell.seat,group.teams[cell.seat]);required(d.digest===cell.context_sha&&d.digest===a.context_sha256&&eq(d.ctx,a.context)&&eq(d.legal,a.legal)&&a.incumbent===cell.actor,'public context');
    required(!['seed','future','opponent','prng','oracle','teams'].some(k=>Object.hasOwn(a.context,k)),'private key in public context');
    if(!z.teacher){required(a.preferred===null&&a.labels.length===0,'unsupported alternate accepted');rows.push({id,verified:true,alt:null,candidates:0});continue;}
    const alt=z.alternate,v=replay(alt.teams,group.seed,alt.steps);required(v&&!v.ended,'alternate replay');
    try{const d1=context(v,cell.seat,group.teams[cell.seat]);required(d.digest===d1.digest&&eq(d.ctx,d1.ctx)&&eq(d.legal,d1.legal),'unequal alternate observation');
     required(!eq([b.sides[1-cell.seat].pokemon.map(m=>m.set),b.sides[1-cell.seat].pokemon.map(m=>m.item)],[v.sides[1-cell.seat].pokemon.map(m=>m.set),v.sides[1-cell.seat].pokemon.map(m=>m.item)]),'not actually distinct hidden world');
     required(z.teacher.length===2&&z.teacher.every((r,i)=>r.mode==='robust'&&r.transitions<=cfg.maxTransitions&&r.native_calls<=cfg.maxNativeCalls&&r.candidates.every(c=>d.legal.includes(c))&&r.candidates[0]===a.incumbent&&r.replies.every(c=>arenaLegal(owner,i?v:b,1-cell.seat).includes(c))&&r.grid.every(x=>x.length===r.completed_blocks&&x.every(y=>[0,.5,1].includes(y)))&&r.terminal_rollouts===r.completed_blocks*r.candidates.length+r.unpaired_terminal_rollouts),'invalid native grid');
     const expected=summarize(z.teacher,a.incumbent);required(eq(a.labels,expected.labels)&&a.preferred===expected.preferred&&a.abstain_reason===expected.abstain_reason,'incorrect confidence gate');
     rows.push({id,verified:true,alt:a.paired_world_kind,candidates:a.labels.length,eligible:a.labels.filter(x=>x.eligible).length,preferred:a.preferred!==null});
    }finally{v.destroy();}
   }finally{b.destroy();}
  }
 }
 return {schema:'teacher-transfer-audit',group_count:complete,positions:rows.length,missing:problems,rows};
}
if(require.main===module){const x=verify(process.argv[2],process.argv[3]);console.log(JSON.stringify(x));}
module.exports={verify};
