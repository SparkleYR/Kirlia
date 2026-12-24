'use strict';
// Frozen directed product campaign. Six whole owned native games (both physical
// seats, Protean, Libero and Fire Spin). Full first-attempt result rows retained,
// including explicit unavailability or fallback, not selected for wins.
const fs=require('node:fs'),path=require('node:path'),N=require('./arena.cjs'),U=require('./runtime.cjs');
const cases=[false,true].flatMap(mirror=>['protean','libero','binding'].map(kind=>({kind,mirror,id:kind+'-'+Number(mirror),seed:318+Number(mirror)})));
async function main(){
 const root=path.resolve(__dirname,'../../out/meta-practice-effects-smoke'),dir=fs.mkdtempSync((fs.mkdirSync(root,{recursive:true}),path.join(root,'attempt-'))),rows=[];
 for(const c of cases){
  const sub=path.join(dir,c.id);fs.mkdirSync(sub);fs.writeFileSync(path.join(sub,'started'),c.id,{flag:'wx'});const frames=[],start=performance.now();
  try{
   const r=await N.run({...N.options(['--'+c.kind+'-example','--experimental-actor','--seed',String(c.seed),'--pace-ms','0']),effectsMirror:c.mirror},{dir:sub,print:()=>{},onPage:f=>{
    const e=f.analysis?.currentEffects;
    frames.push({phase:f.phase,turn:f.turn,pending:!!f.pending,effects:e||null,speed:f.analysis?.speed?.length??null,damage:f.analysis?.damage?.length??null,elapsedMs:f.analysis?.elapsedMs??null});
   }});
   const log=r.log&&JSON.parse(fs.readFileSync(r.log)),expected=c.kind==='binding'?'binding residual':'currently Normal-type',seen=frames.some(f=>f.effects?.facts.some(x=>x.includes(expected))),type=c.kind!=='binding';
   const first=r.actorStats.effectDecisions.filter(d=>d.turn===2),ownGate=[0,1].every(i=>first.some(d=>d.seat===i&&(type?d.typeProofs>0&&d.status==='computed':d.bindingProofs>0&&d.withheld&&d.status==='fallback'&&/Public binding uncertainty/.test(d.reason))));
   const noNumericAmbiguous=frames.every(f=>!f.effects?.withheld||f.speed===0&&f.damage===0);
   const passed=!!(r.complete&&log?.native_revision===U.PIN&&log.schema==='kirlia-meta-next-public-3'&&!r.unavailable&&seen&&ownGate&&noNumericAmbiguous);
   rows.push({case:c,status:passed?'complete':'gate-failed',nativeComplete:r.complete,turns:r.turns,verified:!!log,hash:log?.public_transcript_sha256,policy:log?.sparring_policy,winner:log?.winner,unavailable:r.unavailable,seen,ownGate,noNumericAmbiguous,actorStats:r.actorStats,retryStats:r.retryStats,frames,wallMs:performance.now()-start});
  }catch(e){rows.push({case:c,status:'failed',error:e.message,frames,wallMs:performance.now()-start});}
  fs.writeFileSync(path.join(sub,'result.json'),JSON.stringify(rows.at(-1))+'\n',{flag:'wx'});console.log(c.id,rows.at(-1).status,rows.at(-1).turns??'-');
 }
 const file=path.join(dir,'summary.json');fs.writeFileSync(file,JSON.stringify({native:U.PIN,policy:'experimental-direct-frozen-actor-effects-v3',scope:'Fixed directed native effects product smoke, not strategic efficacy; actual public binding uncertainty intentionally uses own-request fallback',rows},null,2)+'\n',{flag:'wx'});console.log(file);if(rows.some(r=>r.status!=='complete'))process.exitCode=1;
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
