'use strict';
// Product availability smoke, not strategic efficacy. Every case creates its own
// corrected native battle and independently verifies its complete transcript.
const fs=require('node:fs'),path=require('node:path'),{options,run}=require('./arena.cjs'),{PIN}=require('./runtime.cjs');
const cases=[...Array.from({length:12},(_,seed)=>({id:'fixture-'+seed,flags:['--seed',String(seed+120)]})),{id:'garchomp',flags:['--seed','131','--garchomp-example']},{id:'commander',flags:['--seed','132','--commander-example']},{id:'student',flags:['--seed','133','--commander-example','--play']},{id:'actor-garchomp',flags:['--seed','134','--garchomp-example','--experimental-actor']},{id:'actor-commander',flags:['--seed','135','--commander-example','--experimental-actor']},{id:'actor-student',flags:['--seed','136','--garchomp-example','--experimental-actor','--play']},...Array.from({length:6},(_,k)=>({id:'directed-imprison-'+k,flags:['--imprison-example','--experimental-actor'],mirror:k%2===1,revealed:k===2||k===3,absent:k>=4}))];
async function smoke(){
 const root=path.resolve(__dirname,'../../out/meta-practice-next-smoke'),dir=fs.mkdtempSync((fs.mkdirSync(root,{recursive:true}),path.join(root,'attempt-'))),rows=[];
 for(const c of cases){
  const sub=path.join(dir,c.id);fs.mkdirSync(sub);const mark=path.join(sub,'started');fs.writeFileSync(mark,c.id,{flag:'wx'});
  const frames=[],start=performance.now();try{
   const r=await run({...options([...c.flags,'--pace-ms','0']),imprisonMirror:c.mirror,imprisonRevealed:c.revealed,imprisonAbsent:c.absent},{dir:sub,print:()=>{},ask:async p=>p.startsWith('Choose four')?'4516':'1',onPage:f=>frames.push({phase:f.phase,pending:!!f.pending,turn:f.turn,marginals:f.marginal?.rows?.length||0,reserve:f.reserve?.status||null,ms:f.analysis?.elapsedMs??null,swallowed:!![...f.own||[],...f.foe||[]].some(p=>p.detail?.includes('Inside ')),effects:f.analysis?.currentEffects?{facts:f.analysis.currentEffects.facts.length,support:f.analysis.currentEffects.support.length,withheld:f.analysis.currentEffects.withheld}:null,unavailable:f.analysis?.headline==='Analysis unavailable for this state.'})});
   const log=r.log?JSON.parse(fs.readFileSync(r.log)):null;
   rows.push({id:c.id,status:r.complete?'complete':'incomplete',turns:r.turns,winner:log?.winner||null,verified:!!log&&log.native_revision===PIN,policy:log?.sparring_policy,actorStats:r.actorStats,retryStats:r.retryStats,hash:log?.public_transcript_sha256||null,unavailable:r.unavailable,frames,wallMs:performance.now()-start});
  }catch(e){rows.push({id:c.id,status:'failed',error:e.message,frames,wallMs:performance.now()-start});}
  fs.writeFileSync(path.join(sub,'result.json'),JSON.stringify(rows.at(-1))+'\n',{flag:'wx'});console.log(c.id,rows.at(-1).status,rows.at(-1).turns??'-',rows.at(-1).unavailable??'-');
 }
 const file=path.join(dir,'summary.json');fs.writeFileSync(file,JSON.stringify({native:PIN,policy:'basic-scripted-effects-v3 plus experimental-direct-frozen-actor-effects-v3',scope:'Fresh effects-v3 own request menu completed game smoke; directed hidden/revealed/absent Imprison both seats; not strategic efficacy.',rows},null,2)+'\n',{flag:'wx'});console.log(file);
 if(rows.some(r=>r.status!=='complete'||!r.verified||r.unavailable||r.policy==='experimental-direct-frozen-actor-effects-v3'&&!r.actorStats?.computed))process.exitCode=1;
}
if(require.main===module)smoke().catch(e=>{console.error(e.stack);process.exitCode=1;});
