'use strict';
// Sealed fresh native offline synthetic full games. No phone, connected
// game, hidden input to student, or teacher continuation while scoring.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {runtime,FORMAT,publicLines,board,previewCmd,ruleCmd}=require('../../tools/offline_arena.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {stream}=require('../../src/python/kirlia/simulator/md_actions.cjs'),stock=require('../../tools/recovery_slot_remap_bot.cjs');
const {declassifyOwn}=require('./encoder.cjs'),{rank,validate}=require('./student.cjs'),B=require('../value_v2/generate.cjs'),E=require('../value_v2/expansion/generate.cjs'),Q=require('../value_v2/qstudy/generate.cjs');
const cfg={schema:'public-distill-held-1',groups:12,arms:['actor','student'],deadline_ms:3000,max_requests:300,native:'362d3972f02ecc7a1cf69de7d4415e37754202df'};
const owner=runtime(),dex=owner.sim.Dex.mod('champions'),sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'),id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function shuffle(x,r){x=x.slice();for(let j=x.length-1;j>0;j--){const k=Math.floor(r()*(j+1));[x[j],x[k]]=[x[k],x[j]];}return x;}
function fours(six){const out=[];for(let a=0;a<6;a++)for(let b=a+1;b<6;b++)for(let c=b+1;c<6;c++)for(let d=c+1;d<6;d++)out.push([six[a],six[b],six[c],six[d]].map(m=>id(dex.species.get(m.species).baseSpecies)).sort().join('/'));return out;}
function panel(labelManifest){
 const corpus=JSON.parse(fs.readFileSync(labelManifest)),all=[...B.panel(owner),...E.panel(owner),...Q.panel(),...corpus.groups],excluded=new Set(all.flatMap(g=>g.teams.flatMap(fours)));
 const pool=[...new Map(require('../../tests/fixtures/competitive/md-synthetic-v1.json').rosters.filter(r=>r.split==='development').flatMap(r=>r.team).map(m=>[sha(m),m])).values()],rnd=stream(9537167),groups=[];
 const original=excluded.size;
 for(let g=0;g<cfg.groups;g++){
  const teams=[];for(let side=0;side<2;side++){let ok=false;for(let n=0;n<5000&&!ok;n++){
   const team=[],sp=new Set(),items=new Set();for(const m of shuffle(pool,rnd)){if(team.length===6)break;const s=id(dex.species.get(m.species).baseSpecies),it=id(m.item);if(sp.has(s)||it&&items.has(it))continue;sp.add(s);if(it)items.add(it);team.push(m);}
   const all=fours(team);if(all.some(k=>excluded.has(k))||!owner.team(team).valid)continue;all.forEach(k=>excluded.add(k));teams.push(team);ok=true;
  }if(!ok)throw Error('Could not find disjoint held six');}
  groups.push({group:g,teams,seeds:[47001+g*26,47012+g*26]});
 }
 return {cfg,teacher_manifest_sha256:crypto.createHash('sha256').update(fs.readFileSync(labelManifest)).digest('hex'),excluded_possible_fours:original,new_possible_fours:excluded.size-original,groups};
}
function create(row,seat){const seed=row.seeds[seat];return new owner.sim.Battle({formatid:FORMAT,seed:[421,seed,911,seed*1297%65536],send(){},p1:{name:'A',team:structuredClone(row.teams[0])},p2:{name:'B',team:structuredClone(row.teams[1])}});}
async function game(row,seat,arm,model){
 const b=create(row,seat),bot=[],trace=[],journal=[],created=performance.now();let setup;
 try{
  for(let i=0;i<2;i++)bot.push(await stock.start({'bot-side':i?'opponent':'trainer'}));setup=performance.now()-created;
  while(!b.ended&&trace.length<cfg.max_requests){
   const phase=b.sides.map(s=>s.requestState||''),cs=[null,null],pub=board(publicLines(b));
   for(const i of [seat,1-seat]){
    if(!phase[i])continue;const started=performance.now(),deadline=started+cfg.deadline_ms,legal=arenaLegal(owner,b,i),s=b.sides[i];
    if(phase[i]==='teampreview'){cs[i]=previewCmd(b,i,pub);continue;}
    if(phase[i]==='switch'){cs[i]=ruleCmd(b,i,legal,pub);continue;}
    const w=owner.clone(b);w.prng=new owner.sim.PRNG([173,1999,3001,4709]);
    try{
     const incumbent=await bot[i].choose(w,row.teams,trace.length,started,legal),atr=bot[i].journal.at(-1),anchorMs=performance.now()-started;
     if(!legal.includes(incumbent))throw Error('Nonlegal public actor');
     let learned=null;
     if(i===seat&&arm==='student'&&!atr.generic_fallback){
      try{
       if(performance.now()<deadline){
        const ctx={seat:i,public_prefix:publicLines(w),own_registration:row.teams[i],own:declassifyOwn(w.sides[i])};
        learned=rank(model,dex,ctx,legal,incumbent,deadline);
        if(performance.now()>=deadline)learned={...learned,choice:incumbent,revised:false,tardy:true,reason:'deadline-final-check'};
       }else learned={choice:incumbent,revised:false,tardy:true,reason:'actor deadline'};
      }catch(e){throw Error('Student contract failure '+e.message);}
     }
     cs[i]=learned?.choice??incumbent;
     if(!legal.includes(cs[i]))throw Error('Nonlegal student');
     journal.push({turn:b.turn,revision:trace.length,seat:i,focus:i===seat,actor:incumbent,choice:cs[i],generic_fallback:!!atr.generic_fallback,
       first_ms:atr.first_valid_ms??null,anchor_ms:anchorMs,total_ms:performance.now()-started,anchor_calls:atr.native_calls??null,learner:learned});
    }finally{w.destroy();}
   }
   const pending=phase.map(Boolean);
   for(let i=0;i<2;i++)if(pending[i]&&!legalAt(b,i,cs[i]))throw Error('Native command rejected');
   trace.push(cs);
  }
  if(!b.ended)throw Error('Game censored at request cap');const replay=create(row,seat),transcript=sha(publicLines(b));
  try{for(const cs of trace){const p=replay.sides.map(s=>!!s.requestState);for(let i=0;i<2;i++)if(p[i]&&!legalAt(replay,i,cs[i]))throw Error('Replay command rejected');}
   if(!replay.ended||replay.winner!==b.winner||transcript!==sha(publicLines(replay)))throw Error('Native game transcript replay mismatch');
  }finally{replay.destroy();}
  return {group:row.group,seat,seed:row.seeds[seat],arm,status:'complete',outcome:b.winner===b.sides[seat].name?1:b.winner?0:.5,turns:b.turn,trace,transcript,journal,setup_ms:setup};
 }finally{b.destroy();await Promise.all(bot.map(x=>x.close()));}
}
function legalAt(b,i,c){return b.choose(b.sides[i].id,c);}
async function main(){
 if(owner.runtime.revision!==cfg.native)throw Error('Simulator pin mismatch');
 const [mode,a,b,c,d]=process.argv.slice(2);
 if(mode==='--manifest'){fs.writeFileSync(b,JSON.stringify(panel(a),null,2)+'\n',{flag:'wx'});return;}
 if(mode==='--shard'){
  const model=validate(JSON.parse(fs.readFileSync(a))),m=JSON.parse(fs.readFileSync(b)),i=+c,n=+d;
  if(model.training_manifest_sha256!==m.teacher_manifest_sha256||JSON.stringify(m.cfg)!==JSON.stringify(cfg)||!Number.isInteger(i)||!Number.isInteger(n)||i<0||i>=n)throw Error('Lock mismatch');
  for(const row of m.groups)if(row.group%n===i)for(let seat=0;seat<2;seat++)for(const arm of seat?['student','actor']:['actor','student']){try{console.log(JSON.stringify(await game(row,seat,arm,model)));}
   catch(e){console.log(JSON.stringify({group:row.group,seat,seed:row.seeds[seat],arm,status:'failed',reason:e.message}));}}
  return;
 }
 throw Error('Use --manifest LABEL_MANIFEST FILE or --shard STUDENT FROZEN_MANIFEST IDX COUNT');
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={cfg,panel,create,game};
