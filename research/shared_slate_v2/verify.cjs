'use strict';
// Structural + independent commands-only native replay, no teacher outcome generation needed.
// A separate Python reducer verifies values from the raw per-command terminal grids.
const fs=require('fs'),path=require('path'),zlib=require('zlib'),crypto=require('crypto');
const {step,owner}=require('../../tools/strategy_eval.cjs'),V=require('../teacher-transfer-v1/generate.cjs'),O=require('../../tools/oracle_teacher_v2.cjs'),{publicLines}=require('../../tools/offline_arena.cjs');
const {publicSlate}=require('./slate.cjs'),{signedFoe}=require('./teacher.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),sha=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex'),ok=(x,m)=>{if(!x)throw Error(m);};
function raw(teams,seed,steps){let b=V.create(teams,seed);try{for(const cs of steps)step(b,cs);return b;}catch(e){b.destroy();throw e;}}
function verify(mfile,dir){
 const man=JSON.parse(fs.readFileSync(mfile)),dex=owner.sim.Dex.mod('champions');let replayed=0,positions=0,exact=0,rawGrids=0,worldReplies=0;
 for(const g of man.groups){
  const p=JSON.parse(fs.readFileSync(path.join(dir,'prefix-'+g.id+'.json')));ok(p.id===g.id&&p.split===g.split&&p.prefix_ok,'bad source');
  const done=raw(g.teams,g.seed,p.steps);try{ok(done.ended&&done.winner===p.winner&&sha(publicLines(done))===p.transcript,'command-only full replay');}finally{done.destroy();}replayed++;
  for(const c of p.selected){
   const id=g.id+'-'+c.seat+'-'+c.rev,read=tag=>JSON.parse(fs.readFileSync(path.join(dir,tag+'-'+id+'.json'))),r=read('public'),z=read('oracle'),bs=[];positions++;
   try{
    const b=raw(g.teams,g.seed,p.steps.slice(0,c.rev));bs.push(b);const d=V.context(b,c.seat,g.teams[c.seat]);
    ok(!b.ended&&eq(z.episode_prefix,p.steps.slice(0,c.rev))&&eq(d.ctx,r.context)&&eq(d.legal,r.legal)&&d.digest===r.context_sha256&&r.incumbent===c.actor&&r.turn===c.turn&&r.rev===c.rev&&r.roster_group===g.id&&r.split===g.split,'semantic context');
    ok(eq(Object.keys(r.context).sort(),['own','own_registration','public_prefix','seat']),'private or omitted context fields');
    let S=null;try{S=publicSlate(dex,d.ctx,d.legal,c.actor);}catch(e){if(r.slate.length||!r.abstain_reason||!r.abstain_reason.includes(e.message))throw e;}
    if(S)ok(eq(S.commands,r.slate)&&eq(S.sources,r.slate_sources)&&r.slate[0]===c.actor,'slate reconstruction');
    if(!z.alternate){ok(!r.preferred&&!r.labels.length&&!z.teacher.length&&!r.block_count,'unsupported label');continue;}
    const v=raw(z.alternate.teams,g.seed,z.alternate.steps);bs.push(v);const D=V.context(v,c.seat,g.teams[c.seat]);
    ok(!v.ended&&eq(D.ctx,d.ctx)&&eq(D.legal,d.legal)&&D.digest===d.digest&&eq(publicSlate(dex,D.ctx,D.legal,c.actor),S)&&!eq(signedFoe(b,c.seat),signedFoe(v,c.seat)),'non-equivalent observations or identical living builds');
    ok(z.teacher.length===2&&r.labels.length===r.slate.length,'world count');exact++;
    bs.forEach((w,j)=>{
     const e=z.teacher[j],opp=arenaLegal(owner,w,1-c.seat);
     ok(e.replies.length===4&&e.replies.every(q=>opp.includes(q.command))&&eq(r.labels.map(a=>a.action),r.slate),'private reply/focal root legality');
     ok(e.grid.length===r.slate.length&&e.grid.every(a=>a.length===16&&a.every(x=>[0,.5,1,null].includes(x)))&&e.rollouts===e.grid.flat().length&&e.terminal===e.grid.flat().filter(x=>x!==null).length,'terminal grid mask');worldReplies+=e.replies.length;rawGrids+=e.grid.length;
    });
   }finally{bs.forEach(w=>w.destroy());}
  }
 }
 return {verified_source_episodes:replayed,verified_prefixes:positions,verified_exact_distinct_world_pairs:exact,legally_verified_paired_grids:rawGrids,verified_reply_commands:worldReplies};
}
module.exports={verify,raw};if(require.main===module)console.log(JSON.stringify(verify(process.argv[2],process.argv[3])));
