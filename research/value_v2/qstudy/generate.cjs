'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {runtime,publicLines}=require('../../../tools/offline_arena.cjs'),{command,stream,style}=require('../../../src/python/kirlia/simulator/md_actions.cjs');
const {value}=require('../../../src/python/kirlia/simulator/live-model.cjs'),F=require('../features.cjs'),V=require('../expansion/relations.cjs');
const base=require('../generate.cjs'),previous=require('../expansion/generate.cjs'),{eligibility,candidates}=require('../expansion/preservation.cjs');
const actor=require('../../../src/python/kirlia/resources/md-manual-actor.json'),model=require('../expansion/checkpoints/teacher.json');
const cfg={schema:'kirlia-counterfactual-q-1',train:48,calibrate:12,evaluate:20,maxAttempt:3,planningSamples:2,trainRollouts:2,testRollouts:4,roots:6,replies:3,ridge:.05,pairMix:.5,meanWeight:.65,pin:'362d3972f02ecc7a1cf69de7d4415e37754202df',nativeSlope:1.0440862507194693};
const rootFeatures=['alive','hp','status_sleep','poison','effective_speed_boost','tailwind','attacking_slots','usable_recovery','backline_cover','best_unique_resource'];
const actionNames=('is_attack is_priority is_guard is_switch is_heal is_setup is_speedcontrol is_other double_guard double_attack focus_same spread ally_target repeated_guard fakeout_early attack_with_low_hp priority_with_low_hp preserves_low_hp move_power worst_danger switched_bench_hp endangered_hp').split(' ');
const deltaNames=['alive','hp','hp_active','low_active','offensive_boost','defense_boost','effective_speed_boost','tailwind','fresh_fakeout','active_damage_pp','bench_damage_pp','active_items','usable_recovery','best_coverage','critical_pressure','backline_cover','act_first_koroll','safe_ko','vulnerable_slow','doomed_ordinary','insurance_switch','reserve_can_clean','low_health_wincon'];
const names=['nativeMean','teacherMean','nativeWorstSample','teacherWorstSample','terminalExactRate',...rootFeatures.filter(k=>V.names.includes(k)).map(k=>'root_'+k),...actionNames.map(k=>'own_'+k),...actionNames.map(k=>'reply_'+k),...deltaNames.map(k=>'afterMinusBefore_'+k)];
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const rng=(purpose,...ids)=>{const h=crypto.createHash('sha256').update(['counterfactual-q-research-1',purpose,...ids].join(':')).digest();return [h.readUInt16BE(0),h.readUInt16BE(2),h.readUInt16BE(4),h.readUInt16BE(6)];};
const mean=x=>x.reduce((a,b)=>a+b,0)/Math.max(1,x.length);
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const owner=runtime(),P=base.fours;
if(owner.runtime.revision!==cfg.pin)throw Error('Pin mismatch');
function shuffle(xs,r){xs=xs.slice();for(let j=xs.length-1;j>0;j--){const k=Math.floor(r()*(j+1));[xs[j],xs[k]]=[xs[k],xs[j]];}return xs;}
function panel(){
 const used=new Set([...base.panel(owner),...previous.panel(owner)].flatMap(g=>g.teams.flatMap(P))),r=stream(7292541);
 const pool=[...new Map(require('../../../tests/fixtures/competitive/md-synthetic-v1.json').rosters.filter(g=>g.split==='development').flatMap(g=>g.team).map(m=>[JSON.stringify(m),m])).values()],rows=[];
 for(const [split,count] of Object.entries(cfg).filter(([k])=>['train','calibrate','evaluate'].includes(k))){for(let g=0;g<count;g++){
  const teams=[];for(let i=0;i<2;i++){let ok=false;for(let x=0;x<10000&&!ok;x++){const s=[],sp=new Set(),items=new Set();for(const m of shuffle(pool,r)){
   if(s.length===6)break;if(sp.has(id(m.species))||m.item&&items.has(id(m.item)))continue;sp.add(id(m.species));if(m.item)items.add(id(m.item));s.push(m);}
   const keys=P(s);if(keys.some(k=>used.has(k))||!owner.team(s).valid)continue;keys.forEach(k=>used.add(k));teams.push(s);ok=true;
  }if(!ok)throw Error('Exhausted legal new roster draw');}
  rows.push({group:rows.length,split,teams});
 }}
 return rows;
}
const pay=(b,i)=>{if(!b.ended)throw Error('Censored game');return b.winner===b.sides[i].name?1:b.winner?0:.5;};
function agents(purpose,group,seat,k){return [0,1].map(i=>{const rn=rng(purpose,group,seat,k,i),r=stream(rn[0]+rn[1]*65536),s=style(r),usesActor=(k+i+seat)%3!==0;return {r,s,actor:usesActor?{policy:actor,sample:false,decisions:0,changed:0}:null};});}
function propose(b,ag){const w=owner.clone(b);w.prng=new owner.sim.PRNG(rng('proposal-scratch',0));const defaults=[0,0];
 try{const cs=w.sides.map((s,i)=>{if(!s.requestState)return null;
   const c=command(w,s,ag[i].r,ag[i].s,s.requestState==='move'?ag[i].actor:null);
   if(!s.choose(c)||!s.isChoiceDone()){defaults[i]++;return 'default';}return c;});
  return {cs,defaults};
 }finally{w.destroy();}}
function discover(row,i){const tries=[];
 for(let k=0;k<cfg.maxAttempt;k++){
  const seed=44001+row.group*12+i*3+k,b=base.make(owner,row.teams,seed),r=stream(10945+seed),order=row.teams.map(()=> 'team '+shuffle([1,2,3,4,5,6],r).slice(0,4).join('')),trace=[order],ag=agents('discover-proposal',row.group,i,k);
  let defaults=0;try{base.appendStep(b,order);
   while(!b.ended&&trace.length<300){
    const e=eligibility(b,i);if(e){const root=owner.clone(b);return {root,e,tries:[...tries,{seed,trace,publicPrefix:hash(publicLines(b)),defaults,reached:true}]};}
    const p=propose(b,ag);defaults+=p.defaults.reduce((x,y)=>x+y,0);base.appendStep(b,p.cs);trace.push(p.cs);
   }
   if(!b.ended)throw Error('Discovery censored');tries.push({seed,reached:false,trace,defaults,terminal:hash(publicLines(b))});
  }finally{b.destroy();}
 }
 return {root:null,tries};
}
const guards=new Set(['protect','detect','endure','kingsshield','spikyshield','silktrap','banefulbunker','wideguard','quickguard']);
const setups=new Set(['swordsdance','calmmind','nastyplot','dragondance','quiverdance','irondefense','bulkup','coaching']);
const speedControl=new Set(['tailwind','trickroom','icywind','electroweb','thunderwave','scaryface','rocktomb','bulldoze']);
function action(b,seat,c,slot){
 const s=b.sides[seat],fo=s.foe.active,parts=c.split(', ').map((str,k)=>{
  const mon=s.active[k],parts=str.split(' '),m=parts[0]==='move'?b.dex.moves.get(s.activeRequest?.active?.[k]?.moves[+parts[1]-1]?.id):null,hp=mon?.maxhp?mon.hp/mon.maxhp:0;
  return {hp,m,attack:!!m?.exists&&m.category!=='Status',guard:guards.has(m?.id),sw:parts[0]==='switch',priority:!!m?.exists&&(m.priority>0||m.id==='grassyglide'&&b.field.terrain==='grassyterrain'),target:Number(parts[2])||0,
   low:hp<.4,stall:!!mon?.volatiles?.stall,used:mon?.activeMoveActions>0,mega:parts.some(p=>p.startsWith('mega')),replacement:parts[0]==='switch'?s.pokemon[+parts[1]-1]:null,
   threat:mon?Math.max(0,...fo.filter(f=>f?.hp).flatMap(f=>f.getTypes().map(t=>b.dex.getImmunity(t,mon)?Math.pow(2,b.dex.getEffectiveness(t,mon)):0))):0};});
 const count=p=>parts.filter(p).length;
 const f=parts[slot];
 return [count(x=>x.attack),count(x=>x.priority&&x.attack),count(x=>x.guard),count(x=>x.sw),count(x=>!!x.m?.heal),count(x=>setups.has(x.m?.id)),count(x=>speedControl.has(x.m?.id)),count(x=>!!x.m?.exists&&!x.attack&&!x.guard&&!x.sw),Number(parts.every(x=>x.guard)),Number(parts.every(x=>x.attack)),Number(parts.every(x=>x.attack&&x.target>0&&x.target===parts[0].target)),count(x=>['allAdjacent','allAdjacentFoes'].includes(x.m?.target)),count(x=>!!x.m?.exists&&x.target<0),count(x=>x.guard&&x.stall),count(x=>x.m?.id==='fakeout'&&!x.used),count(x=>x.attack&&x.low),count(x=>x.attack&&x.priority&&x.low),count(x=>x.low&&(x.guard||x.sw)),parts.reduce((z,x)=>z+(x.m?.basePower||0)/100,0),Math.max(...parts.map(x=>x.threat)),parts.reduce((z,x)=>z+(x.replacement?x.replacement.hp/x.replacement.maxhp:0),0),f?.hp??0];
}
function iterate(root,i,ours,foes,row,reply,j,k,previousVec,lowSlot,foeLowSlot){
 const planning=[],ac=action(root,i,row,lowSlot),rc=action(root,1-i,reply,foeLowSlot),ind=v=>V.names.indexOf(v);
 for(let n=0;n<cfg.planningSamples;n++){
  const b=owner.clone(root);b.prng=new owner.sim.PRNG(rng('q-planning',j,k,n));let replacement=0;
  // j,k are GROUP/SEAT, not row/reply. Identical random stream per paired action cell.
  try{base.appendStep(b,i?[reply,row]:[row,reply]);
   while(!b.ended&&b.sides.some(s=>s.requestState==='switch')&&replacement<12){base.appendStep(b,b.sides.map(s=>s.requestState?'default':null));replacement++;}
   if(!b.ended&&!b.sides.every(s=>s.requestState==='move'))throw Error('Incomplete planning leaf');
   if(b.ended){const o=pay(b,i);planning.push({native:o,teacher:o,terminal:true,delta:deltaNames.map(x=>(['alive','hp'].includes(x)?(2*o-1)*4:previousVec[ind(x)])-previousVec[ind(x)]),replacements:replacement});}
   else {const v=V.teacher(b,i);planning.push({native:1/(1+Math.exp(-cfg.nativeSlope*value(b,{own:true,opponent:true})*(i?-1:1))),teacher:V.predict(model,v),terminal:false,delta:deltaNames.map(x=>v[ind(x)]-previousVec[ind(x)]),replacements:replacement});}
  }finally{b.destroy();}
 }
 const vals=[mean(planning.map(p=>p.native)),mean(planning.map(p=>p.teacher)),Math.min(...planning.map(p=>p.native)),Math.min(...planning.map(p=>p.teacher)),mean(planning.map(p=>Number(p.terminal))),
   ...rootFeatures.filter(x=>ind(x)>=0).map(k=>previousVec[ind(k)]),...ac,...rc,...deltaNames.map((x,k)=>mean(planning.map(p=>p.delta[k])))];
 if(vals.length!==names.length||!vals.every(Number.isFinite))throw Error('Invalid direct-Q vector');
 return {x:vals,native:vals[0],teacher:vals[1],planningExact:planning.every(p=>p.terminal),replacements:planning.reduce((z,x)=>z+x.replacements,0)};
}
function completion(root,i,ours,reply,g,k,n){
 const seed=rng('q-completion',g,k,n),b=owner.clone(root),ag=agents('completion-policy',g,k,n),steps=[i?[reply,ours]:[ours,reply]];let defaults=0;
 b.prng=new owner.sim.PRNG(seed);
 try{
  base.appendStep(b,steps[0]);
  while(!b.ended&&steps.length<300){const p=propose(b,ag);defaults+=p.defaults.reduce((a,c)=>a+c,0);base.appendStep(b,p.cs);steps.push(p.cs);}
  const outcome=pay(b,i),digest=hash(publicLines(b)),r=owner.clone(root);r.prng=new owner.sim.PRNG(seed);
  try{for(const c of steps)base.appendStep(r,c);if(pay(r,i)!==outcome||hash(publicLines(r))!==digest)throw Error('Counterfactual replay mismatch');}finally{r.destroy();}
  return {y:outcome,seed,steps,defaults,transcript:digest};
 }finally{b.destroy();}
}
function context(root,i,group,e){
 const start=performance.now(),ours=candidates(root,i,e.endangeredSlot),foes=candidates(root,1-i,0,true),rootX=V.teacher(root,i),
  foeLow=root.sides[1-i].active.map((m,k)=>[m?.hp?m.hp/m.maxhp:2,k]).sort((a,b)=>a[0]-b[0])[0][1],prepare=performance.now()-start;
 const t=performance.now(),grid=ours.rows.map(row=>foes.rows.map(reply=>iterate(root,i,ours,foes,row,reply,group,i,rootX,e.endangeredSlot,foeLow)));
 return {ours,foes,grid,prepare_ms:prepare,planning_ms:performance.now()-t};
}
function attempt(row,i){
 const d=discover(row,i);if(!d.root)return {split:row.split,group:row.group,seat:i,missing:true,tries:d.tries};
 const root=d.root;try{
  const c=context(root,i,row.group,d.e),count=row.split==='evaluate'?cfg.testRollouts:cfg.trainRollouts;
  // Feature computation and clock finish BEFORE any simulated continuation labels exist.
  const labels=c.ours.rows.map(action=>c.foes.rows.map(reply=>Array.from({length:count},(_,n)=>completion(root,i,action,reply,row.group,i,n))));
  return {split:row.split,group:row.group,seat:i,tries:d.tries,eligible:d.e,...c,labels};
 }finally{root.destroy();}
}
if(require.main===module){const [mode,a,b]=process.argv.slice(2),rows=panel();
 if(mode==='--manifest')fs.writeFileSync(a,JSON.stringify({cfg,names,groups:rows},null,2)+'\n');
 else if(mode==='--shard'){const [i,n]=[+a,+b];if(!Number.isInteger(i)||!Number.isInteger(n)||i<0||i>=n)throw Error('Wrong shard');for(const row of rows)if(row.group%n===i)for(let k=0;k<2;k++)console.log(JSON.stringify(attempt(row,k)));}
 else throw Error('Use --manifest FILE or --shard N COUNT');}
module.exports={cfg,names,panel,owner,attempt,discover,context,completion,action,rng};
