'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),os=require('node:os'),{performance}=require('node:perf_hooks');
const {owner,sim,ours}=require('../../tools/strategy_eval.cjs');
const {publicLines}=require('../../tools/offline_arena.cjs');
const {arenaLegal,hasRevivalRequest}=require('../../tools/recovery_menu.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {fastNext,slowNext}=require('./next.cjs');
const core=require('../early_forks/panel.json').rosters,fit=require('../public_expectation/panel.json').rosters.filter(r=>r.split==='fit');
const styles=['heuristic','aggressive','defensive'],hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const ms=()=>performance.now(),rows=[],rollouts=[],events=[],mix={};
function step(b,c){
 const phase=b.sides.map(s=>!!s.requestState);for(let i=0;i<2;i++)if(phase[i])assert(b.choose(b.sides[i].id,c[i]),'native rejected '+c[i]);
}
function decision(b,i,style,fast){
 const probe=owner.clone(b),before=hash(probe.toJSON()),rng=JSON.stringify(probe.prng.seed),tele={};
 const p=probe.sides[i].constructor.prototype,orig=p.choose;let calls=0,choice=null,error=null,t0;
 // Side probe count includes exact legal validation irrespective of the
 // native Battle.choose cap, which is measured separately in full rollout.
 p.choose=function(...a){calls++;return orig.apply(this,a);};
 try{t0=ms();try{choice=(fast?fastNext:slowNext)(probe,i,style,()=>{},tele);}catch(e){error=e.message;}
  const elapsed=ms()-t0,after=hash(probe.toJSON()),endRng=JSON.stringify(probe.prng.seed);
  assert.equal(rng,endRng,'candidate query consumed native RNG');
  assert.equal(before,after,'candidate query mutated native current position');
  return {choice,error,elapsed,calls,...tele};
 }finally{p.choose=orig;probe.destroy();}
}
function compare(b,i,style,label){
 const before=hash(b.toJSON()),first=rows.length%2;
 let a,z;if(first){z=decision(b,i,style,true);a=decision(b,i,style,false);}else{a=decision(b,i,style,false);z=decision(b,i,style,true);}
 assert.equal(hash(b.toJSON()),before);assert.equal(a.choice,z.choice,label+' '+i+' '+style);assert.equal(a.error,z.error,label+' native exception differs');
 rows.push({label,turn:b.turn,seat:i,phase:b.sides[i].requestState,style,old:a,fast:z});
 return a;
}
function full(b,seed,which){
 const w=owner.clone(b),stepLog=[],start=ms(),tel={};
 w.prng=new sim.PRNG([4703,seed,8917,(seed*191)%65536]);let transitions=0;
 try{
  while(!w.ended&&stepLog.length<180){
   const phase=w.sides.map(s=>s.requestState||''),cmd=w.sides.map((s,i)=>!phase[i]?null:(which?fastNext:slowNext)(w,i,i?'defensive':'heuristic',()=>{},tel));
   step(w,cmd);transitions+=phase.filter(Boolean).length;stepLog.push({phase,cmd});
  }
  assert(w.ended,'terminal rollout did not finish');
  return {elapsed:ms()-start,winner:w.winner,turns:w.turn,transitions,commands:stepLog,transcript:hash(publicLines(w)),...tel};
 }finally{w.destroy();}
}
function paired(b,label,j){
 const seed=35081+j*31,raw=hash(b.toJSON());let a,z;if(j%2){z=full(b,seed,true);a=full(b,seed,false);}else{a=full(b,seed,false);z=full(b,seed,true);}
 assert.equal(raw,hash(b.toJSON()));for(const key of ['winner','turns','transitions','transcript','commands'])assert.deepEqual(a[key],z[key],label+' full '+key);
 rollouts.push({label,seed,turn:b.turn,old:a,fast:z});
}
function game(q,j){
 const fixed=[ours,q.variant[(j%2)].team],reg=j%2?[fixed[1],fixed[0]]:fixed,bring=j%2?['1234','1645']:['1645','1234'];
 const b=new sim.Battle({formatid:owner.format().id,seed:[917,38111+j*97,2273,(38111+j*97)*59%65536],send(){},p1:{name:'Left',team:structuredClone(reg[0])},p2:{name:'Right',team:structuredClone(reg[1])}});
 try{
  step(b,bring.map(s=>'team '+s));let count=0,first=false,late=false;
  while(!b.ended&&count++<180){
   const phase=b.sides.map(s=>s.requestState||'');
   if(phase.includes('move')&&!first){paired(b,q.id+' start',j*2);first=true;}
   if(phase.includes('move')&&b.turn>=3&&!late){paired(b,q.id+' later',j*2+1);late=true;}
   const p=b.sides.map((s,i)=>{
    if(!phase[i])return null;
    let best;for(const style of styles){const x=compare(b,i,style,q.id);if(style==='heuristic')best=x;}
    if(best.error)throw Error('ordinary game unsupported: '+best.error);return best.choice;
   });step(b,p);
  }
  assert(b.ended,'mechanics game request cap');events.push({id:q.id,turns:b.turn,pairedStart:first,pairedLate:late,transcript:hash(publicLines(b))});
 }finally{b.destroy();}
}
function row(species,ability,moves,item='',nature='Serious',evs={}){return {species,ability,item,moves,nature,evs};}
function directed(){
 const set={own:[row('rillaboom','Grassy Surge',['grassyglide','fakeout','woodhammer','highhorsepower'],'Assault Vest','Adamant',{atk:32,hp:32,spd:2}),row('salamence','Intimidate',['protect','hypervoice','dracometeor','tailwind'],'Salamencite','Timid',{spe:32,spa:32,hp:2})],
 opponent:[row('garchomp','Rough Skin',['protect','earthpower','dracometeor','powergem'],'Garchompite Z','Modest',{spe:32,spa:32,hp:2}),row('whimsicott','Prankster',['tailwind','encore','protect','moonblast'],'Focus Sash','Timid',{spe:32,hp:32,spa:2})],
 bench:{own:[],opponent:[]},known_four:{own:true,opponent:true},allow_mega:{own:true,opponent:true}};
 const ledger={turn:4,pokemon:{own:{rillaboom:{hp:.08,active_turns:1},salamence:{protected_turn:3,protect_chain:1}},opponent:{garchomp:{status:'par'},whimsicott:{last_move:'tailwind',volatiles:{encore:{move:'tailwind',remaining:[2,2],source:'spectator-lock'}}}}},
 field:{terrain:{id:'grassyterrain',remaining:[2,2]},trickroom:{id:'trickroom',remaining:[1,1]}}};
 const b=createPosition(owner,set,ledger);
 try{
  for(let i=0;i<2;i++)for(const s of styles)compare(b,i,s,'priority/Encore/Protect/TrickRoom/Mega');
 }finally{b.destroy();}
 const cmdsc={...set,opponent:[row('dondozo','Unaware',['protect','earthquake','orderup'],'Leftovers','Adamant',{hp:32,atk:32,spd:2}),row('tatsugiri','Commander',['icywind','protect','muddywater'],'Focus Sash','Timid',{spe:32,spa:32,hp:2})]};
 const c=createPosition(owner,cmdsc,{turn:3,interactions:{opponent:{host:'dondozo',partner:'tatsugiri'}},pokemon:{opponent:{dondozo:{boosts:{atk:2,def:2,spa:2,spd:2,spe:2}}}}});
 try{for(let i=0;i<2;i++)for(const s of styles)compare(c,i,s,'Commander occupied slot');}finally{c.destroy();}
 const t=structuredClone(ours);t[5]={species:'Pawmot',name:'Pawmot',ability:'Volt Absorb',nature:'Jolly',level:50,evs:{atk:32,spe:32,hp:2},moves:['Revival Blessing','Protect','Double Shock','Fake Out']};
 const valid=owner.team(t);assert(valid.valid);
 const w=new sim.Battle({formatid:owner.format().id,seed:[525,23,733,9637],send(){},p1:{name:'Trainer',team:valid.team},p2:{name:'Partner',team:structuredClone(ours)}});
 const move=(i,s,id)=>'move '+(w.sides[i].activeRequest.active[s].moves.findIndex(m=>m.id===id)+1);
 try{
  step(w,['team 6134','team 1452']);w.p1.pokemon[2].faint();w.resolveFaints();w.makeRequest('move');
  step(w,[move(0,0,'revivalblessing')+', '+move(0,1,'protect'),move(1,0,'protect')+', '+move(1,1,'protect')]);
  assert(hasRevivalRequest(w.p1));assert.deepEqual(arenaLegal(owner,w,0),['switch 3, pass']);
  for(const style of styles)compare(w,0,style,'Revival Blessing exceptional menu');
 }finally{w.destroy();}
}
function quant(xs,q){return [...xs].sort((a,b)=>a-b)[Math.ceil(q*xs.length)-1];}
function summary(){
 const stats=rs=>({n:rs.length,oldMedian:quant(rs.map(x=>x.old.elapsed),.5),oldP95:quant(rs.map(x=>x.old.elapsed),.95),fastMedian:quant(rs.map(x=>x.fast.elapsed),.5),fastP95:quant(rs.map(x=>x.fast.elapsed),.95),
 oldTotalMs:rs.reduce((a,b)=>a+b.old.elapsed,0),fastTotalMs:rs.reduce((a,b)=>a+b.fast.elapsed,0),oldProbes:rs.reduce((a,b)=>a+(b.old.calls||0),0),fastProbes:rs.reduce((a,b)=>a+(b.fast.calls||0),0),direct:rs.reduce((a,b)=>a+(b.fast.direct||0),0),fallback:rs.reduce((a,b)=>a+(b.fast.fallback||0),0),exceptions:rs.filter(x=>x.old.error).map(x=>({label:x.label,error:x.old.error}))});
 return {host:os.cpus()[0]?.model,node:process.version,pin:owner.runtime.revision,events,decisions:stats(rows),moveOnly:stats(rows.filter(r=>r.phase==='move')),pairedRollouts:stats(rollouts),rows,rollouts};
}
if(require.main===module){directed();for(const [i,r] of [...fit,...core].entries())game(r,i);console.log(JSON.stringify(summary()));}
module.exports={compare,directed,game,summary};
