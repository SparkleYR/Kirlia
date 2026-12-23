'use strict';
// Forecast-only held-out comparison on 18 sealed public-assumed teams. The
// projected side never sees hidden opposing sheet, actual commands or RNG.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,dex,ours,step,rankPairs,realCommand}=require('./strategy_eval.cjs');
const {DeadlineForecast,warmInput}=require('./bench_clock_games.cjs');
const {buildSample,correctForecast}=require('./recovery_projection.cjs');
const {details}=require('./priority_v3_policy.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const {extractChannelMessages}=require('../out/engine/md/upstream/dist/sim/battle.js');
const pinned=require('../tests/fixtures/competitive/md-postgame-entry-clock-v1.json'),meta=require('../tests/fixtures/competitive/md-recovery-panel-v1.json');
const cfg={panel:meta.sha256,seats:[1,2],ownBring:'3614',seed:47801,deadline:3000};
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const active=m=>m&&!m.fainted&&m.hp>0&&!m.volatiles.commanding;
const state=(b,i)=>b.sides[i].active.filter(active).map(m=>({species:m.species.id,slot:m.position,item:m.item,ability:m.ability,speed:m.getActionSpeed(),
 nativeAbility:Object.values(dex.species.get(m.species.id).abilities).map(sim.toID).includes(m.ability)}));
const lookup=(rows,s)=>rows.find(m=>m.species===s);
function legalChoice(b,i){const legal=new Set(owner.legal(b,i));return rankPairs(b,b.sides[i],i?'defensive':'aggressive').find(r=>legal.has(r.choice))?.choice||[...legal][0];}
function priority(b,i,a){const source=b.sides[i].active.find(x=>active(x)&&x.species.id===a.actor),move=b.dex.getActiveMove(a.move),team=a.target_side==='ally'?b.sides[i]:b.sides[1-i],target=team.active.find(x=>active(x)&&x.species.id===a.target);return b.runEvent('ModifyPriority',source,target,move,b.singleEvent('ModifyPriority',move,null,source,target,null,move.priority));}
function interacting(b,i,a,z){if(!a?.move||!z?.move)return false;const x=b.dex.moves.get(a.move),y=b.dex.moves.get(z.move);if(x.category==='Status'||y.category==='Status'||a.mega||z.mega||priority(b,i,a)!==priority(b,1-i,z))return false;
 const touches=(m,v,other)=>m.target_side==='foe'&&m.target===other||['allAdjacent','allAdjacentFoes'].includes(v.target);return touches(a,x,z.actor)||touches(z,y,a.actor);}
function replay(b,i,cmd){b.prng=new sim.PRNG([71,41801,719,1271]);const n=owner.advanceBattle(b,cmd);try{return {moves:n.log.slice(b.log.length).filter(x=>x.startsWith('|move|')).map(l=>l.split('|')[2].slice(0,3)),ownFainted:n.sides[i].active.map(m=>!!m?.fainted),foeFainted:n.sides[1-i].active.map(m=>!!m?.fainted)};}finally{n.destroy();}}
function executed(log,i,a,z){if(!log)return null;const x=log.moves.indexOf('p'+(i+1)+'ab'[a.slot]),y=log.moves.indexOf('p'+(2-i)+'ab'[z.slot]);return {both:x>=0&&y>=0,order:x>=0&&y>=0?Math.sign(y-x):null,faintNoMove:x<0&&log.ownFainted[a.slot]||y<0&&log.foeFainted[z.slot]};}
function compare(s,ledger,j,actions,truth){let b;try{b=createPosition(owner,s,ledger,j);const own=state(b,0),foe=state(b,1),cmd=[realCommand(b.p1,actions.own),realCommand(b.p2,actions.opponent)];let log=null;
 if(cmd.every((x,i)=>x&&owner.legal(b,i).includes(x)))log=replay(b,0,cmd);
 return {valid:true,own,foe,mapped:!!log,pairs:truth.map(p=>{const a=lookup(own,p.own),z=lookup(foe,p.foe);return {own:p.own,foe:p.foe,sign:a&&z?Math.sign(a.speed-z.speed):null,executed:a&&z?executed(log,0,a,z):null};})};
 }catch(e){return {valid:false,error:'native forecast comparison'};}finally{b?.destroy();}}
async function audit(row,seat,bring,f){
 const i=seat-1,registered=i?[row.team,ours]:[ours,row.team],ids=registered.map(x=>x.map(m=>sim.toID(m.species))),b=new sim.Battle({formatid:owner.format().id,seed:[271,cfg.seed,4201,311],send(){},p1:{name:'A',team:structuredClone(registered[0])},p2:{name:'B',team:structuredClone(registered[1])}});
 try{step(b,(i?[bring,cfg.ownBring]:[cfg.ownBring,bring]).map(x=>'team '+x));
  const start=performance.now(),log=extractChannelMessages(b.log.join('\n'),[0])[0];
  const {sample,unsupported}=buildSample({b,i,ownTeam:registered[i],revision:[row.id,seat,bring].join(':'),lines:log});
  if(!sample)throw Error('No public sample for sealed opening');
  let out=null,status='unknown';try{if(!unsupported){out=await f.requestUntil(sample,start+cfg.deadline);status=out.status;}else status='unsupported';}catch(e){status=/clock|timeout|deadline/i.test(e.message)?'clock':'adapter-error';}
  const rawTimely=performance.now()-start<cfg.deadline&&out?.model_id===f.modelId&&status==='scenarios_only';
  const fixed=rawTimely?correctForecast(out.request,sample):null;
  const ms=performance.now()-start,timely=ms<cfg.deadline&&!!fixed;
  // Only now read the separate own/foe assumed native truth and choose the
  // deterministic comparator moves; these never entered the forecast.
  const own=state(b,i),foe=state(b,1-i),cmd=[legalChoice(b,0),legalChoice(b,1)],actions={own:details(b,i,cmd[i]),opponent:details(b,1-i,cmd[1-i])};
  const actual=replay(b,i,cmd),truth=own.flatMap(a=>foe.map(z=>({own:a.species,foe:z.species,sign:Math.sign(a.speed-z.speed),interacting:interacting(b,i,actions.own.find(x=>x.actor===a.species),actions.opponent.find(x=>x.actor===z.species)),executed:executed(actual,i,a,z)})));
  const facts=foe.map(z=>{const rec=sample.ledger.pokemon.opponent[z.species]||{},who='p'+(2-i)+'ab'[z.slot];
   const revealed=log.some(l=>/^\|-(?:weather|fieldstart)\|/.test(l)&&l.split('|').some(x=>x==='[from] ability: '+dex.abilities.get(z.ability).name)&&l.split('|').some(x=>x.startsWith('[of] '+who+':')));
   return {...z,itemKnown:!!rec.item,abilityKnown:!!rec.ability||revealed,abilityLedgerKnown:!!rec.ability};});
  const cheap=compare(sample.scenario,sample.ledger,0,actions,truth),rawWorlds=rawTimely?(out.request?.scenarios||[]).map((s,j)=>compare(s,out.request.ledger,j,actions,truth)):[],worlds=timely?fixed.scenarios.map((s,j)=>compare(s,fixed.ledger,j,actions,truth)):[];
  return {case:row.id,seat,bring,ms,status,timely,rawTimely,unsupported,rawWorlds,joint:timely?fixed.joint??null:null,inputDigest:hash(JSON.stringify(sample)),truth,foe:facts,cheap,worlds};
 }finally{b.destroy();await f.drain();}
}
async function trial(models,db,panel){
 const bytes=fs.readFileSync(panel),raw=bytes[0]===0x1f&&bytes[1]===0x8b?zlib.gunzipSync(bytes):bytes;if(hash(raw)!==cfg.panel)throw Error('Wrong recovery panel');
 const rows=JSON.parse(raw).rosters,f=new DeadlineForecast({python:process.env.PYTHON||'python',models:path.resolve(models),database:path.resolve(db),manifestHash:pinned.manifest_sha256,adapterTimeout:60000});
 try{const t=performance.now(),warm=await f.requestUntil(warmInput(),t+60000);if(warm.model_id!==pinned.model_id||warm.status!=='scenarios_only')throw Error('Wrong model');
  console.log(JSON.stringify({contract:cfg,source_hash:hash(fs.readFileSync(__filename)),projection_hash:hash(fs.readFileSync(require.resolve('./recovery_projection.cjs'))),warm_ms:performance.now()-t}));
  for(const row of rows)for(const seat of cfg.seats)for(const bring of meta.rosters.find(x=>x.id===row.id).orders)console.log(JSON.stringify(await audit(row,seat,bring,f)));
 }finally{await f.shutdown();}
}
if(require.main===module)trial(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
