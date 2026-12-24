'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),os=require('node:os'),{performance}=require('node:perf_hooks');
const {owner,sim,ours}=require('../../tools/strategy_eval.cjs'),{publicLines}=require('../../tools/offline_arena.cjs');
const {arenaLegal,hasRevivalRequest}=require('../../tools/recovery_menu.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {advance,reference}=require('./advance.cjs');
const core=require('../early_forks/panel.json').rosters,fit=require('../public_expectation/panel.json').rosters.filter(r=>r.split==='fit');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'),now=()=>performance.now();
const rows=[],controls=[],events=[];
function digest(b){return hash(b.toJSON());}
function step(b,cmds){const p=b.sides.map(s=>!!s.requestState);for(let i=0;i<2;i++)if(p[i])assert(b.choose(b.sides[i].id,cmds[i]));}
function fixed(i,q){
 const teams=[ours,q.variant[(i+1)%2].team],reg=i%2?[teams[1],teams[0]]:teams,order=i%2?['1234','3154']:['3154','1234'];
 const b=new sim.Battle({formatid:owner.format().id,seed:[1021,41081+i*101,3307,(41081+i*101)*41%65536],send(){},p1:{name:'Left',team:structuredClone(reg[0])},p2:{name:'Right',team:structuredClone(reg[1])}});step(b,order.map(s=>'team '+s));return b;
}
function run(root,k,txn,styles){
 if(global.gc)global.gc();
 let w=owner.clone(root);w.prng=new sim.PRNG([157,42013+k*137,593,7807+k*11]);const commands=[],tele={};
 const state0=digest(root),proto=sim.Battle.prototype,choose=proto.choose,base=owner.clone;
 const mem0=process.memoryUsage();let peakHeap=mem0.heapUsed,peakRSS=mem0.rss,native=0,clones=0,cloneMs=0,cost=0;
 proto.choose=function(...args){native++;return choose.apply(this,args);};owner.clone=function(...args){const t=now(),z=base.apply(this,args);cloneMs+=now()-t;clones++;return z;};
 const start=now();
 try{
  while(!w.ended&&commands.length<180){
   const pre=digest(w),t=now(),z=(txn?advance:reference)(w,styles,()=>{},tele);cost+=now()-t;
   if(z.battle!==w){assert.equal(digest(w),pre,'successful transaction mutated source');w.destroy();w=z.battle;}
   commands.push({phase:z.phase,cmds:z.cmds,state:digest(w)});
   const mem=process.memoryUsage();peakHeap=Math.max(peakHeap,mem.heapUsed);peakRSS=Math.max(peakRSS,mem.rss);
  }
  assert(w.ended,'native request cap');assert.equal(digest(root),state0,'native root state changed');
  return {turns:w.turn,winner:w.winner,transcript:hash(publicLines(w)),terminal:digest(w),commands,native,clones,cloneMs,stepMs:cost,wallMs:now()-start,
   peakHeapBytes:peakHeap,peakHeapDeltaBytes:peakHeap-mem0.heapUsed,peakRssBytes:peakRSS,peakRssDeltaBytes:peakRSS-mem0.rss,...tele};
 }finally{proto.choose=choose;owner.clone=base;w.destroy();}
}
function pair(b,label,k){
 const s=k%2?['aggressive','defensive']:['heuristic','aggressive'];let a,z;
 if(k%2){z=run(b,k,true,s);a=run(b,k,false,s);}else{a=run(b,k,false,s);z=run(b,k,true,s);}
 for(const key of ['turns','winner','transcript','terminal','commands','native'])assert.deepEqual(a[key],z[key],label+' '+key);
 rows.push({label,turn:b.turn,k,styles:s,reference:a,transaction:z});
}
function game(q,i){
 let b=fixed(i,q),n=0,late=false;
 try{
  pair(b,q.id+' opening',i*2);
  while(!b.ended&&n++<180){
   if(!late&&b.turn>=3&&b.sides.some(s=>s.requestState==='move')){pair(b,q.id+' midgame',i*2+1);late=true;}
   reference(b,['heuristic','heuristic'],()=>{},{});
  }
  assert(b.ended);events.push({id:q.id,turns:b.turn,late});
 }finally{b.destroy();}
}
function validateOne(b,label){
 const before=digest(b),a=owner.clone(b),c=owner.clone(b);let r,z,errA=null,errB=null;
 try{
  try{r=reference(a,['heuristic','defensive'],()=>{},{});}catch(e){errA=e.message;}
  let tele={};try{z=advance(c,['heuristic','defensive'],()=>{},tele);}catch(e){errB=e.message;}
  assert.equal(errA,errB,label+' error');
  if(!errA){assert.deepEqual(r.cmds,z.cmds,label+' command');assert.deepEqual(r.phase,z.phase,label+' phase');assert.equal(digest(r.battle),digest(z.battle),label+' state');}
  controls.push({label,error:errA,commands:r?.cmds,transaction:z?.transaction??false,tele});
  if(z?.battle&&z.battle!==c)z.battle.destroy();
 }finally{a.destroy();c.destroy();assert.equal(before,digest(b));}
}
function set(species,ability,moves,item='',nature='Serious',evs={}){return {species,ability,moves,item,nature,evs};}
function directed(){
 const s={own:[set('rillaboom','Grassy Surge',['grassyglide','fakeout','woodhammer','highhorsepower'],'Assault Vest','Adamant',{hp:32,atk:32,spd:2}),
 set('salamence','Intimidate',['protect','dracometeor','hypervoice','tailwind'],'Salamencite','Timid',{spe:32,spa:32,hp:2})],
 opponent:[set('garchomp','Rough Skin',['protect','earthpower','dracometeor','powergem'],'Garchompite Z','Modest',{spe:32,spa:32,hp:2}),
 set('whimsicott','Prankster',['tailwind','encore','protect','moonblast'],'Focus Sash','Timid',{spe:32,hp:32,spa:2})],bench:{own:[],opponent:[]},known_four:{own:true,opponent:true},allow_mega:{own:true,opponent:true}};
 const b=createPosition(owner,s,{turn:4,pokemon:{own:{rillaboom:{hp:.08,active_turns:1},salamence:{protected_turn:3,protect_chain:1}},opponent:{garchomp:{status:'par'},whimsicott:{last_move:'tailwind',volatiles:{encore:{move:'tailwind',remaining:[2,2],source:'spectator-lock'}}}}},field:{terrain:{id:'grassyterrain',remaining:[2,2]},trickroom:{id:'trickroom',remaining:[1,1]}}});
 try{
  validateOne(b,'priority, Fake Out, guards, Encore, Mega, Trick Room');
  const q=arenaLegal(owner,b,1).filter(c=>c.split(', ').some(p=>p.startsWith('move')));
  for(const cmd of q.slice(0,2)){
   const p=owner.clone(b);try{assert(p.p2.choose(cmd));const before=digest(p);
    assert.throws(()=>advance(p,['aggressive','heuristic']),/Submitted hidden choice refused/);assert.equal(before,digest(p));controls.push({label:'pre-submitted opposing command refused',same:['opaque']});}finally{p.destroy();}
  }
 }finally{b.destroy();}
 const a=createPosition(owner,{...s,opponent:[set('dondozo','Unaware',['protect','earthquake','orderup'],'Leftovers','Adamant',{hp:32,atk:32,spd:2}),set('tatsugiri','Commander',['protect','icywind','muddywater'],'Focus Sash','Timid',{spe:32,spa:32,hp:2})]},
 {turn:3,interactions:{opponent:{host:'dondozo',partner:'tatsugiri'}},pokemon:{opponent:{dondozo:{boosts:{atk:2,def:2,spa:2,spd:2,spe:2}}}}});
 try{validateOne(a,'Commander passenger');}finally{a.destroy();}
 const t=structuredClone(ours);t[5]={species:'Pawmot',name:'Pawmot',ability:'Volt Absorb',nature:'Jolly',level:50,evs:{atk:32,spe:32,hp:2},moves:['Revival Blessing','Protect','Double Shock','Fake Out']};
 const valid=owner.team(t);assert(valid.valid);
 const w=new sim.Battle({formatid:owner.format().id,seed:[525,23,733,9637],send(){},p1:{name:'Trainer',team:valid.team},p2:{name:'Partner',team:structuredClone(ours)}});
 const move=(i,s,id)=>'move '+(w.sides[i].activeRequest.active[s].moves.findIndex(m=>m.id===id)+1);
 try{step(w,['team 6134','team 1452']);w.p1.pokemon[2].faint();w.resolveFaints();w.makeRequest('move');step(w,[move(0,0,'revivalblessing')+', '+move(0,1,'protect'),move(1,0,'protect')+', '+move(1,1,'protect')]);
  assert(hasRevivalRequest(w.p1));assert.deepEqual(arenaLegal(owner,w,0),['switch 3, pass']);validateOne(w,'Revival Blessing baseline exception');}finally{w.destroy();}
 const forced=fixed(0,fit[0]);try{for(const m of forced.p1.active)m.faint();forced.resolveFaints();forced.checkFainted();forced.makeRequest('switch');assert(forced.p1.requestState==='switch');validateOne(forced,'forced double replacement');}finally{forced.destroy();}
}
const q=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1];
function stats(k){const x=rows.map(r=>r[k]);return Object.fromEntries(['wallMs','stepMs','clones','cloneMs','peakHeapDeltaBytes','peakRssDeltaBytes','native'].map(name=>[name,{median:q(x.map(v=>v[name]),.5),p95:q(x.map(v=>v[name]),.95),total:x.reduce((s,v)=>s+v[name],0)}]));}
if(require.main===module){
 // Timestamp annotations are irrelevant native mechanics; fix wall clock for
 // full serialized-state equality while performance.now remains monotonic.
 const date=Date.now;Date.now=()=>1790000000000;
 try{directed();for(const [i,q] of [...fit,...core].entries())game(q,i);console.log(JSON.stringify({host:os.cpus()[0]?.model,node:process.version,gc:!!global.gc,controls,events,summary:{reference:stats('reference'),transaction:stats('transaction')},rows}));}
 finally{Date.now=date;}
}
module.exports={run,pair,directed,game};
