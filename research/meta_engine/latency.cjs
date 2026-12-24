'use strict';
// Descriptive CPU timing ONLY, not a strategic evaluation. Both opponents
// and future random draws belong exclusively to the isolated game driver.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto'),os=require('node:os');
const {runtime,team,publicLines,board,previewCmd,ruleCmd,FORMAT}=require('../../tools/offline_arena.cjs');
const {arenaLegal}=require('../../tools/recovery_menu.cjs');
const {analyze}=require('./engine.cjs');
const root=path.join(__dirname,'../..'),file=path.join(root,'tests/fixtures/competitive/md-recovery-panel-v1.json.gz');
const raw=z.gunzipSync(fs.readFileSync(file)),pin=require('../../tests/fixtures/competitive/md-recovery-panel-v1.json');
if(crypto.createHash('sha256').update(raw).digest('hex')!==pin.sha256)throw Error('panel mismatch');
const rs=JSON.parse(raw).rosters,prior=require('../meta_only/observed-sets.json');
const arena=runtime(),engine=runtime(),games=[],rows=[];
for(const [roster,seed] of [['recovery-top-1',431],['recovery-top-2',433],['recovery-top-3',439],['recovery-top-4',443]]){
 const own=team(arena,require('../../src/python/kirlia/resources/md-practice.json').paste);
 const opp=team(arena,rs.find(r=>r.id===roster).team);
 const b=new arena.sim.Battle({formatid:FORMAT,seed:[525,seed,733,(seed*419)%65536],p1:{name:'Trainer',team:structuredClone(own)},p2:{name:'Partner',team:structuredClone(opp)},send(){}});
 try{
  for(let i=0;!b.ended&&i<256;i++){
   const p=publicLines(b),pub=board(p),phase=b.sides.map(s=>s.requestState);
   if(phase[0]){
    const a=analyze({owner:engine,prior,publicLines:p,ownRegistration:structuredClone(own),seat:0,ownRequest:structuredClone(b.p1.activeRequest)});
    rows.push({roster,seed,i,turn:a.turn,phase:a.phase,elapsedMs:a.elapsedMs,damage:a.damage.length,speed:a.speed.length,issues:a.unknown.filter(s=>!s.startsWith('Registration counts')),covered:a.coverage.speedProjected,worlds:a.coverage.damageWorlds});
   }
   const cmds=phase.map((ph,i)=>!ph?null:ph==='teampreview'?previewCmd(b,i,pub):ruleCmd(b,i,arenaLegal(arena,b,i),pub));
   for(const [j,c] of cmds.entries())if(c&&!b.choose(b.sides[j].id,c))throw Error('Native choice rejected');
  }
  games.push({roster,seed,complete:b.ended,turns:b.turn});
 }finally{b.destroy();}
}
const timed=rows.filter(r=>r.phase==='turn'),ds=timed.map(r=>r.elapsedMs).sort((a,b)=>a-b),q=p=>ds[Math.ceil(p*ds.length)-1];
process.stdout.write(JSON.stringify({description:'descriptive local CPU timing, deterministic native rule versus rule; no performance comparison',node:process.version,platform:process.platform,cpu:os.cpus()[0]?.model,revision:arena.runtime.revision,games,summary:{turnForecasts:ds.length,p50Ms:q(.5),p95Ms:q(.95),maxMs:ds.at(-1),withDamage:timed.filter(r=>r.damage).length,withSpeed:timed.filter(r=>r.speed).length},rows},null,2)+'\n');
