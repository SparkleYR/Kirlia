'use strict';
const test=require('node:test'),A=require('node:assert/strict');
const {runtime,publicLines}=require('../../tools/offline_arena.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{names,preparation}=require('./features.cjs'),{schema,validate,rank,explainMean,makePublicContext}=require('./student.cjs'),{args}=require('./practice.cjs');
const {declassifyLabel,convert}=require('./prepare.cjs');
const G=require('../value_v2/generate.cjs'),V=require('../teacher-transfer-v1/generate.cjs'),o=runtime(),R=require('../../tests/fixtures/competitive/md-synthetic-v1.json').rosters.filter(r=>r.split==='development'),teams=[R[0].team,R[1].team];
function withBoard(f){const b=G.make(o,teams,3783);try{G.appendStep(b,['team 1234','team 1234']);const ctx=makePublicContext(b.p1,teams[0],0,publicLines(b)),legal=arenaLegal(o,b,0);return f(b,ctx,legal);}finally{b.destroy();}}
function model(gate=false){const w=names.map(n=>n==='anchor_exact'?-1:0);return {schema,release:false,view:'spectator-prefix-and-own-menu',names,coefficients:Array.from({length:48},()=>[...w]),calibration_gate:gate,margin:.05};}
test('public feature inputs equal teacher representation and do not encode actual hidden foe fields',()=>withBoard((b,ctx,legal)=>{
 A.deepEqual(ctx,V.context(b,0,teams[0]).ctx);
 const x=preparation(b.dex,ctx,legal,legal[0]);A.equal(x.commands[0],legal[0]);A.equal(x.commands.length,6);A.ok(x.x.every(r=>r.length===names.length));A.ok(x.x[0].every(v=>v===0));
 b.p2.pokemon[2].item='choicescarf';b.p2.pokemon[3].hp=1;b.p2.pokemon[3].ability='levitate';b.p2.active[0].moveSlots[0].pp=1;b.prng=new o.sim.PRNG([533,232,13,46]);
 A.deepEqual(x,preparation(b.dex,makePublicContext(b.p1,teams[0],0,publicLines(b)),legal,legal[0]));
 // Include explicit after-position information in an input: reject, don't silently use it.
 A.throws(()=>preparation(b.dex,{...ctx,public_prefix:[...ctx.public_prefix,'|win|Trainer']},legal,legal[0]));
}));
test('calibration rejection and deadline retain actual anchor; opt-in diagnostic only revises on common slate',()=>withBoard((b,ctx,legal)=>{
 const m=model(),a=legal[0];A.deepEqual(rank(m,b.dex,ctx,legal,a,Infinity).reason,'calibration-rejected');
 const opt=rank(m,b.dex,ctx,legal,a,Infinity,{diagnostic:true});A.ok(opt.revised);A.ok(preparation(b.dex,ctx,legal,a).commands.includes(opt.choice));A.notEqual(a,opt.choice);
 const exp=explainMean(m,b.dex,ctx,legal,a,opt.choice);A.ok(Math.abs(exp.score-opt.gain)<1e-12);A.ok(Math.abs(exp.mean-exp.uncertainty_penalty-exp.score)<1e-12);A.equal(exp.terms[0].name,'anchor_exact');
 A.equal(rank(m,b.dex,ctx,legal,a,0,{diagnostic:true,now:()=>1}).reason,'deadline-before-encode');
 let t=0;const late=rank(m,b.dex,ctx,legal,a,1,{diagnostic:true,now:()=>t++});A.equal(late.reason,'deadline-after-encode');A.equal(late.choice,a);
 A.throws(()=>rank(m,b.dex,ctx,legal,'not legal'));A.throws(()=>validate({...m,margin:0}));
}));
test('matched-world verification rejects fabricated sample counts, false paired gains or slate substitution',()=>withBoard((b,ctx,legal)=>{
 const w={samples:8,robust:.625,anchor_robust:.5,delta:.125,paired_net:1,paired_won:1,paired_lost:0,paired_tie:7,paired_outcomes:[1,0,0,0,0,0,0,0],outcomes:[1,1,1,1,1,0,0,0],anchor_outcomes:[0,1,1,1,1,0,0,0]};
 A.equal(declassifyLabel({eligible:true,worlds:[w,w]})[0].n,8);A.equal(declassifyLabel({eligible:false,worlds:[]}),null);
 A.throws(()=>declassifyLabel({eligible:true,worlds:[w,{...w,paired_net:-2}]}));
 A.throws(()=>declassifyLabel({eligible:true,worlds:[w,{...w,anchor_outcomes:w.outcomes}]}));
 A.throws(()=>convert(b.dex,{schema:'teacher-shared-slate-2',context:ctx,legal,incumbent:legal[0],slate:[legal[0]],labels:[]}),/slate mismatch/);
}));
test('CLI keeps replay and diagnostic play separate',()=>{A.deepEqual(args([]),{seed:undefined,diagnostic:false,verify:null});A.equal(args(['--diagnostic','--seed','34']).seed,34);A.throws(()=>args(['--verify','x','--diagnostic']));A.throws(()=>args(['--seed','-1']));});
