'use strict';
// Fresh predetermined local scripted native prefixes. Compare the actual
// shipped old public actor controller against the portability adapter, never
// use either decision to select the next sampled position.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const A=require('../../tools/offline_arena.cjs'),N=require('../meta_ui_next/arena.cjs'),S=require('../meta_ui_next/scripted.cjs'),R=require('./actor.cjs'),stock=require('../../tools/recovery_slot_remap_bot.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{menuPub}=require('../../tools/recovery_projection.cjs'),{actions,key}=require('../../tools/recovery_actions.cjs'),{boardState,policyBoard}=require('../meta_ui_next/annotations.cjs');
const owner=A.runtime(),sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const sample=[{tag:'snow',index:2},{tag:'Garchomp-Z',index:4,garchomp:true},{tag:'rain',index:7},{tag:'general-fast',index:8},{tag:'Trick Room',index:10},{tag:'Commander',index:0,commander:true}];
const grid=sample.flatMap((r,j)=>[17771,46801].map((seed,i)=>({...r,seed,swap:!!i,j})));
function game(c,teams){return new owner.sim.Battle({formatid:A.FORMAT,p1:{name:'One',team:structuredClone(teams[0])},p2:{name:'Two',team:structuredClone(teams[1])},seed:[6221,c.seed,561,Math.imul(c.seed,711)&65535],send(){}});}
const comparable=(side,cmd,pub)=>{const a=actions(side,cmd,menuPub(side,pub));return a?key(a):null;};
async function compare(b,i,teams,rev,bot){
 const legal=arenaLegal(owner,b,i),lines=A.publicLines(b),pub=A.board(lines),side=b.sides[i],before=JSON.stringify(b.toJSON()),own=teams[i];
 const t=performance.now(),d=R.rank({owner,b,i,ownTeam:own,publicLines:lines,revision:rev,legal,deadlineMs:3000});const direct=d.chosen||A.ruleCmd(b,i,legal,pub),directMs=performance.now()-t;
 assert.equal(JSON.stringify(b.toJSON()),before);const copy=owner.clone(b),z=performance.now();let deployed,j;
 try{deployed=await bot.choose(copy,teams,rev,z,legal);j=bot.journal.at(-1);}finally{copy.destroy();}
 assert.ok(legal.includes(direct)&&legal.includes(deployed));assert.equal(JSON.stringify(b.toJSON()),before);
 return {turn:b.turn,seat:i,revision:rev,publicDigest:sha(lines),ownRequestDigest:sha(side.activeRequest),direct,old:deployed,directSemantic:comparable(side,direct,pub),oldSemantic:comparable(side,deployed,pub),sameCommand:direct===deployed,sameSemantic:comparable(side,direct,pub)===comparable(side,deployed,pub),directComputed:d.status==='computed',oldComputed:!j.generic_fallback,directReason:d.reason,oldReason:j.reason,directMs,oldMs:j.final_ms,oldFirstMs:j.first_valid_ms,slotRemapped:d.slotRemapped,oldSlotRemapped:!!j.slot_remap_selected};
}
async function run(dir){
 fs.mkdirSync(dir,{recursive:false});const root=path.resolve(__dirname,'../..'),lock={native:owner.runtime.revision,grid,source:Object.fromEntries(['research/meta_actor_next/parity.cjs','research/meta_actor_next/actor.cjs','tools/recovery_slot_remap_bot.cjs','tools/recovery_decision.cjs','tools/recovery_actor_policy.cjs','tools/recovery_projection.cjs','src/python/kirlia/simulator/manual-policy.cjs','src/python/kirlia/resources/md-manual-actor.json'].map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex')]))};
 fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(lock)+'\n',{flag:'wx'});
 const bots=[await stock.start({'bot-side':'trainer'}),await stock.start({'bot-side':'opponent'})];let rev=0;
 try{for(const [k,c] of grid.entries()){
 const f=path.join(dir,String(k).padStart(3,'0')+'.json');fs.closeSync(fs.openSync(f+'.started','wx'));
 const base=N.fixture(owner,c.index,!!c.garchomp,!!c.commander).teams,teams=c.swap?[...base].reverse():base,b=game(c,teams),rows=[],steps=[];
 try{
  while(!b.ended&&steps.length<150){
   const phase=b.sides.map(s=>s.requestState||''),lines=A.publicLines(b),cmd=[null,null];
   for(let i=0;i<2;i++)if(phase[i]){
    const j=c.swap?1-i:i,legal=arenaLegal(owner,b,i),{pub,swallowed}=boardState(owner,lines,teams[i],i);
    if(phase[i]==='move')rows.push(await compare(b,i,teams,++rev,bots[i]));
    cmd[i]=phase[i]==='teampreview'?(!j&&c.commander?'team 4516':j&&c.commander?'team 5614':j&&c.garchomp?'team 6125':S.preview(b,i,pub)):S.choose(b,i,legal,policyBoard(pub,swallowed));
    if(!legal.includes(cmd[i]))throw Error('Scripted native menu mismatch');
   }
   for(let i=0;i<2;i++)if(phase[i]&&!b.choose(b.sides[i].id,cmd[i]))throw Error('Native advance refused');
   steps.push({phase,cmd});
  }
  if(!b.ended)throw Error('Prefix source game censored');
  const hash=sha(A.publicLines(b)),replay=game(c,teams);
  try{for(const row of steps){assert.deepEqual(replay.sides.map(s=>s.requestState||''),row.phase);for(let i=0;i<2;i++)if(row.phase[i])assert.ok(replay.choose(replay.sides[i].id,row.cmd[i]));}assert.ok(replay.ended);assert.equal(sha(A.publicLines(replay)),hash);}finally{replay.destroy();}
  fs.writeFileSync(f,JSON.stringify({c,ok:true,rows,steps,hash})+'\n',{flag:'wx'});console.log(k,rows.length,'joint-computed exact',rows.filter(x=>x.directComputed&&x.oldComputed&&x.sameSemantic).length);
 }catch(e){fs.writeFileSync(f,JSON.stringify({c,ok:false,error:e.stack,rows,steps})+'\n',{flag:'wx'});console.log(k,'FAILED',e.message);}finally{b.destroy();}
 }
 // Hidden-world invariance: same public Garchomp registration, different actual
 // unrevealed item. The evaluated side receives identical spectator/own inputs.
 const c={seed:44171},base=N.fixture(owner,4,true,false).teams,alter=structuredClone(base);
 alter[1][5].item='Choice Scarf';assert.ok(owner.team(alter[1]).valid);
 const worlds=[game(c,base),game(c,alter)],result=[];
 try{
  for(const b of worlds){assert.ok(b.choose('p1','team 4516'));assert.ok(b.choose('p2','team 6125'));}
  assert.deepEqual(A.publicLines(worlds[0]),A.publicLines(worlds[1]));assert.deepEqual(worlds[0].p1.activeRequest,worlds[1].p1.activeRequest);
  for(const b of worlds)result.push(await compare(b,0,base,++rev,bots[0]));
  assert.equal(result[0].directSemantic,result[1].directSemantic);assert.equal(result[0].oldSemantic,result[1].oldSemantic);
  fs.writeFileSync(path.join(dir,'hidden-invariance.json'),JSON.stringify({samePublic:true,sameOwnRequest:true,actualItems:['Garchompite Z','Choice Scarf'],sameDirect:true,sameDeployed:true,rows:result})+'\n',{flag:'wx'});
 }finally{worlds.forEach(b=>b.destroy());}
 }finally{await Promise.allSettled(bots.map(x=>x.close()));}
}
if(require.main===module)run(process.argv[2]).catch(e=>{console.error(e.stack);process.exitCode=1;});
