'use strict';
// Isolated same-policy portability comparison. No product launcher uses this.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const A=require('../../tools/offline_arena.cjs'),N=require('../meta_ui_next/arena.cjs'),U=require('../meta_ui_next/runtime.cjs'),S=require('../meta_ui_next/scripted.cjs'),{boardState,policyBoard}=require('../meta_ui_next/annotations.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),R=require('./actor-fireboost.cjs'),Gated=require('./actor-raw-alias.cjs');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const cases=[{tag:'snow',index:2},{tag:'Garchomp-Z',index:4,garchomp:true},{tag:'rain',index:7},{tag:'general-fast',index:8},{tag:'Trick Room',index:10},{tag:'Commander',index:0,commander:true}];
const seeds=[30911,59231];
const grid=cases.flatMap((c,j)=>seeds.flatMap(seed=>[false,true].flatMap(swap=>['scripted','gated_actor','hydrated_actor'].map(arm=>({j,...c,seed,swap,arm})))));
function runtime(version){if(version==='old')return {owner:A.runtime(),publicLines:A.publicLines};if(version==='corrected')return {owner:U.runtime(),publicLines:U.publicLines};throw Error('Version must be old or corrected');}
function battle(owner,c,teams){const rows=teams.map((team,i)=>({name:i?'Opponent':'Focal',team:structuredClone(team)}));if(c.swap)rows.reverse();return new owner.sim.Battle({formatid:A.FORMAT,p1:rows[0],p2:rows[1],seed:[1093,c.seed,541,Math.imul(c.seed,1719)&65535],send(){}});}
function actual(owner,c){return N.fixture(owner,c.index,!!c.garchomp,!!c.commander).teams;}
function verify(owner,c,teams,receipt,publicLines){
 const b=battle(owner,c,teams);try{
  for(const x of receipt.steps){if(b.ended||JSON.stringify(b.sides.map(s=>s.requestState||''))!==JSON.stringify(x.phase))throw Error('Replay phase mismatch');for(let i=0;i<2;i++)if(x.phase[i]&&!b.choose(b.sides[i].id,x.cmd[i]))throw Error('Replay rejected command');}
  if(!b.ended||digest(publicLines(b))!==receipt.hash)throw Error('Replay hash mismatch');
 }finally{b.destroy();}
}
function game(owner,c,publicLines){
 const teams=actual(owner,c),mapped=c.swap?[1,0]:[0,1],b=battle(owner,c,teams),steps=[],decisions=[],start=performance.now();let rev=0;
 try{
  while(!b.ended&&rev<180&&b.turn<100){
   const lines=publicLines(b),marks=b.sides.map(s=>s.requestState||''),cmd=[null,null];
   for(let i=0;i<2;i++){
    if(!marks[i])continue;const j=mapped[i],own=teams[j],{pub,swallowed}=boardState(owner,lines,own,i);
    const legal=arenaLegal(owner,b,i);
    if(marks[i]==='teampreview')cmd[i]=!j&&c.commander?'team 4516':j&&c.commander?'team 5614':j&&c.garchomp?'team 6125':S.preview(b,i,pub);
    else{
     const began=performance.now(),fallback=S.choose(b,i,legal,policyBoard(pub,swallowed));
     cmd[i]=fallback;
     if(!j&&c.arm!=='scripted'&&marks[i]==='move'){
      const before=JSON.stringify(b.toJSON()),input={owner,b,i,ownTeam:own,publicLines:lines,revision:rev,legal,deadlineMs:3000};
      const gated=Gated.rank(input),hydrated=R.rank(input);
      if(JSON.stringify(b.toJSON())!==before)throw Error('Actor mutated authoritative native game');
      const r=c.arm==='gated_actor'?gated:hydrated;
      if(r.chosen&&legal.includes(r.chosen)&&r.elapsedMs<3000)cmd[i]=r.chosen;
      else if(r.chosen){r.status='fallback';r.reason='outer deadline or native map';r.chosen=null;}
      decisions.push({turn:b.turn,...r,actual:cmd[i],baseline:fallback,totalMs:performance.now()-began,compare:{gated:gated.chosen,gatedStatus:gated.status,gatedReason:gated.reason,gatedMs:gated.elapsedMs,hydrated:hydrated.chosen,hydratedStatus:hydrated.status,hydratedReason:hydrated.reason,hydratedMs:hydrated.elapsedMs,proofs:hydrated.boostProofs}});

     }
    }
    if(!legal.includes(cmd[i]))throw Error('Native menu refused selected command');
   }
   for(let i=0;i<2;i++)if(marks[i]&&!b.choose(b.sides[i].id,cmd[i]))throw Error('Native choose rejected');
   steps.push({phase:marks,cmd});rev++;
  }
  if(!b.ended)throw Error('Censored after 100 turns or 180 phases');
  return {c,ok:true,native:owner.runtime.revision,winner:b.winner||'draw',score:b.winner==='Focal'?1:b.winner==='Opponent'?0:.5,turns:b.turn,hash:digest(publicLines(b)),steps,decisions,wallMs:performance.now()-start};
 }finally{b.destroy();}
}
function lock(root){
 const files=['research/meta_actor_next/actor-fireboost.cjs','research/meta_actor_next/actor-raw-alias.cjs','research/meta_actor_next/campaign_fireboost.cjs','research/md_rule_audit/flashfire_adapter.cjs','research/meta_ui_next/scripted.cjs','research/meta_ui_next/annotations.cjs','research/meta_ui_next/arena.cjs','research/meta_ui_next/runtime.cjs','tools/recovery_projection.cjs','tools/practice_native_position.cjs','tools/recovery_actions.cjs','tools/recovery_slot_remap.cjs','src/python/kirlia/simulator/manual-policy.cjs','src/python/kirlia/simulator/md_actions.cjs','src/python/kirlia/simulator/md_policy.cjs','src/python/kirlia/resources/md-manual-actor.json','src/python/kirlia/resources/md-preview.json','src/python/kirlia/resources/md-manual-pair.json','src/python/kirlia/resources/md-field.json.gz','research/shared_slate_holdout/panel.json','research/meta_only/observed-sets.json','research/meta_only/registration-teams.json'];
 return {schema:'md-actor-fireboost-qualification-v1',scope:'Corrected native raw-preserving hydrated actor vs gated actor and scripted, fresh fixed seeds; no new meta strength claim',pins:['7aa073fb2e466ad984fa24619312f87e42543a46'],grid,source:Object.fromEntries(files.map(f=>[f,sha(fs.readFileSync(path.join(root,f)))]))};
}
async function main(){
 const [op,version,dir]=process.argv.slice(2),root=path.resolve(__dirname,'../..');if(op==='manifest'){console.log(JSON.stringify(lock(root)));return;}
 if(op!=='run'||!dir)throw Error('manifest | run old|corrected NEW-DIR');
 if(version!=='corrected')throw Error('Fire Boost requires exact corrected runtime');const {owner,publicLines}=runtime(version);const expected=lock(root),r=R.qualify(owner);
 fs.mkdirSync(dir,{recursive:false});fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({...expected,version,metadata:r})+'\n',{flag:'wx'});
 for(let k=0;k<grid.length;k++){
  const c=grid[k],f=path.join(dir,String(k).padStart(3,'0')+'.json');fs.closeSync(fs.openSync(f+'.started','wx'));
  let result;try{result=game(owner,c,publicLines);verify(owner,c,actual(owner,c),result,publicLines);}catch(e){result={c,ok:false,error:e.stack};}
  fs.writeFileSync(f,JSON.stringify(result)+'\n',{flag:'wx'});console.log(version,k,result.ok?result.score+' '+result.decisions.filter(x=>x.status==='computed').length+'/'+result.decisions.length:result.error.slice(0,200));
 }
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});module.exports={runtime,grid,game,actual,verify,lock};
