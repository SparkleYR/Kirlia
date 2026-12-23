'use strict';
// Offline-only fixed stress states and fresh public-registration trajectories.
// Compare a common shallow root portfolio against a bounded continuation
// challenger. No live input or default policy changes.
const fs=require('node:fs'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,ours,rankPairs}=require('./strategy_eval.cjs');
const {make,portfolio}=require('./endgame_guidance.cjs');
const {value}=require('../src/python/kirlia/simulator/live-model.cjs');
const {scoreCells}=require('./tournament_endgame.cjs');
const hsh=b=>crypto.createHash('sha256').update(b).digest('hex');
const cfg={seats:[1,2],planning:[41357,41413,41443,41467,41507],probe:[52153,52201],held:[63103,63113,63131,63149,63211,63247],cap:240,deadline:3000,root:5,replies:3,
 finalists:3,depths:[4,6],heldDepth:48,styles:['heuristic','defensive','aggressive'],discovery:[71039,71059,71069,71081],discoveryMax:90,ownBring:'3614',oppBrings:['1234','1256','3456','2143']};
const mon=(species,ability,moves,nature,evs,item='',extra={})=>({species,ability,moves,nature,evs,item,...extra});
const p=mon('primarina','liquidvoice',['hypervoice','moonblast','haze','protect'],'Modest',{spa:32,hp:32,spe:2});
const h=mon('heatran','flashfire',['heatwave','earthpower','flashcannon','protect'],'Modest',{spa:32,hp:32,spe:2},'shucaberry');
const g=mon('garchomp','roughskin',['earthquake','dragonclaw','rockslide','protect'],'Jolly',{atk:32,spe:32,hp:2});
const r=mon('rillaboom','grassysurge',['fakeout','grassyglide','woodhammer','highhorsepower'],'Adamant',{hp:32,atk:32,spe:2},'assaultvest');
const s=mon('sneasler','unburden',['fakeout','closecombat','direclaw','protect'],'Jolly',{atk:32,spe:32,hp:2},'whiteherb');
const a=mon('arcanine','intimidate',['extremespeed','flareblitz','snarl','protect'],'Adamant',{atk:32,hp:32,spe:2});
const m=mon('milotic','competitive',['scald','icywind','recover','protect'],'Bold',{hp:32,def:32,spa:2},'leftovers');
const x=mon('scizor','technician',['bulletpunch','uturn','swordsdance','protect'],'Adamant',{hp:32,atk:32,spe:2});
const t=mon('torkoal','drought',['eruption','heatwave','earthpower','protect'],'Quiet',{hp:32,spa:32,def:2});
const d=mon('dondozo','unaware',['wavecrash','orderup','protect','rest'],'Adamant',{hp:32,atk:32,spe:2});
const f=mon('farigiraf','armortail',['psychic','hypervoice','trickroom','protect'],'Quiet',{hp:32,spa:32,def:2});
const w=mon('whimsicott','prankster',['moonblast','tailwind','encore','protect'],'Timid',{spa:32,spe:32,hp:2});
const b=mon('basculegion','swiftswim',['wavecrash','aquajet','lastrespects','protect'],'Adamant',{atk:32,spe:32,hp:2});
const e=(id,n)=>({id,remaining:[n,n]});
const fixtures=[
 {id:'sun-expiry-jet',own:[t,p],opponent:[b,g],hp:[[.42,.39],[.31,.46]],field:{weather:e('sunnyday',1)}},
 {id:'room-armor-last',own:[f,h],opponent:[a,g],hp:[[.26,.35],[.45,.53]],field:{trickroom:e('trickroom',1)}},
 {id:'wind-encore',own:[w,g],opponent:[s,p],hp:[[.17,.44],[.50,.49]],sides:{own:{tailwind:e('tailwind',1)}},opponentState:{primarina:{last_move:'protect',protected_turn:7,protect_chain:1}}},
 {id:'rain-recoil',own:[b,s],opponent:[p,r],bench:{own:[h],opponent:[]},hp:[[.15,.47,.69],[.41,.32]],field:{weather:e('raindance',1)},opponentState:{rillaboom:{active_turns:0}}},
 {id:'screen-recovery',own:[m,p],opponent:[g,h],hp:[[.36,.39],[.36,.47]],sides:{own:{lightscreen:e('lightscreen',1)}},ownState:{milotic:{boosts:{spa:2}}}},
 {id:'single-poison-pp',own:[{...d,move_pp:{wavecrash:2,orderup:1,protect:2,rest:1}}],opponent:[{...m,move_pp:{scald:3,icywind:1,recover:2,protect:1}}],hp:[[.27],[.59]],ownState:{dondozo:{status:'tox'}}},
 {id:'two-v-one-recoil',own:[x,p],opponent:[a],hp:[[.31,.22],[.67]],ownState:{scizor:{boosts:{atk:2}}}},
 {id:'repeated-guard-reserve',own:[p,h],opponent:[a,s],bench:{own:[r],opponent:[]},hp:[[.32,.22,.48],[.62,.34]],ownState:{heatran:{last_move:'protect',protected_turn:7,protect_chain:1}},field:{terrain:e('grassyterrain',1)}},
 {id:'priority-block-switch',own:[x,r],opponent:[f,b],bench:{own:[p],opponent:[]},hp:[[.27,.22,.61],[.42,.39]],field:{terrain:e('grassyterrain',2)}},
 {id:'forced-switch-rain',own:[h,p],opponent:[g,m],bench:{own:[r,b],opponent:[]},hp:[[.025,.55,.43,.55],[.43,.48]],field:{weather:e('raindance',1)},prelude:['move 3 1, move 4','move 1, move 2']},
];
const seed=n=>[n%65536,(n*17+11)%65536,(n*37+7)%65536,(n*71+41)%65536];
const result=(b,i)=>b.ended?(b.winner===b.sides[i].name?1:b.winner?-1:0):null;
function run(root,i,action,reply,n,depth,style,stop=()=>false){
 if(stop())return null;
 const b=owner.clone(root);let steps=0,replacements=0,defaults=0;
 try{b.prng=new sim.PRNG(seed(n));while(!b.ended&&steps<depth){
  if(stop())return {incomplete:true,steps,replacements,defaults};
  const pend=b.sides.map(s=>!!s.requestState);if(b.sides.some(s=>s.requestState==='switch'))replacements++;
  const pair=!steps?(i?[reply,action]:[action,reply]):b.sides.map((s,k)=>!s.requestState?null:s.requestState!=='move'?'default':rankPairs(b,s,k===i?'heuristic':style)[0]?.choice||'default');
  steps++;for(let k=0;k<2;k++)if(pend[k]&&!b.choose(b.sides[k].id,pair[k])){if(steps===1)throw Error('Illegal root '+pair[k]);defaults++;if(!b.choose(b.sides[k].id,'default'))throw Error('Illegal continuation default');}
 }
 const outcome=result(b,i);return {steps,replacements,defaults,outcome,heuristic:outcome??Math.tanh(value(b,{own:true,opponent:true})*(i?-1:1)/3)};
 }finally{b.destroy();}
}
function select(b,i,arm){
 const start=performance.now(),elapsed=()=>performance.now()-start,stop=()=>elapsed()>=cfg.deadline;
 let nodes=0,calls=0,first=null,deepSweeps=0,shallowSweeps=0,terminalCells=0,defaults=0,expired=false;
 const original=sim.Battle.prototype.choose;sim.Battle.prototype.choose=function(...x){calls++;return original.apply(this,x);};
 try{
  const rows=portfolio(b,i,cfg.root,true),cols=portfolio(b,1-i,cfg.replies,true),grid=rr=>rr.map(()=>cols.map(()=>[]));
  if(!rows.length||rows[0]===null||!cols.length)throw Error('Missing legal root');
  let incumbent=rows[0],scores=[];
  function sweep(rr,depth,k,data,deep){
   if(nodes+rr.length*cols.length*depth>cfg.cap||stop()){expired=stop();return false;}
   const batch=grid(rr);
   outer:for(let a=0;a<rr.length;a++)for(let j=0;j<cols.length;j++){
    const n=cfg.planning[k%cfg.planning.length]+71*Math.floor(k/cfg.planning.length);
    const q=run(b,i,rr[a],cols[j],n,depth,cfg.styles[k%3],stop);if(!q)break outer;
    nodes+=q.steps;defaults+=q.defaults;terminalCells+=Number(q.outcome!==null&&q.outcome!==undefined);if(q.incomplete)break outer;
    batch[a][j].push(deep?(q.outcome??.25*q.heuristic):q.heuristic);
   }
   if(batch.some(row=>row.some(c=>!c.length))||stop()){expired=stop();return false;}
   batch.forEach((row,a)=>row.forEach((c,j)=>data[a][j].push(c[0])));return true;
  }
  function best(rr,data,tie=[]){
   const v=data.map(scoreCells),m=Math.max(...v),inds=v.map((x,j)=>Math.abs(x-m)<1e-12?j:-1).filter(j=>j>=0);
   const idx=inds.reduce((a,b)=>(tie[b]??0)>(tie[a]??0)?b:a,inds[0]);if(!stop()){incumbent=rr[idx];if(first===null)first=elapsed();}else expired=true;return v;
  }
  const shallow=grid(rows);for(let k=0;k<(arm==='baseline'?1000:1);k++){if(!sweep(rows,1,k,shallow,false))break;shallowSweeps++;scores=best(rows,shallow);}
  if(arm==='adaptive'&&first!==null){
   const shortlist=rows.map((c,j)=>({c,j,s:scores[j]})).sort((a,b)=>b.s-a.s||a.j-b.j).slice(0,cfg.finalists),rr=shortlist.map(x=>x.c),data=grid(rr);
   for(let k=0;;k++){const depth=Math.min(cfg.depths[Math.min(k,1)],Math.floor((cfg.cap-nodes)/(rr.length*cols.length)));if(depth<2||!sweep(rr,depth,k+1,data,true))break;deepSweeps++;best(rr,data,shortlist.map(x=>x.s));}
  }
  return {command:incumbent,roots:rows,replies:cols,nodes,calls,first_ms:first,final_ms:elapsed(),computed:first!==null,expired:expired||stop(),deepSweeps,shallowSweeps,terminalCells,defaults};
 }finally{sim.Battle.prototype.choose=original;}
}
function probe(b,i){
 const rows=portfolio(b,i,6,true),cols=portfolio(b,1-i,4,true);let tested=0,censored=0,defaults=0,separated=false;
 outer:for(const [j,n] of cfg.probe.entries())for(const reply of cols){const seen=new Set();for(const c of rows){const o=run(b,i,c,reply,n,cfg.heldDepth,cfg.styles[j]);tested++;defaults+=o.defaults;if(o.outcome===null)censored++;else seen.add(o.outcome);}if(seen.size>1){separated=true;break outer;}}
 return {tested,censored,defaults,separated};
}
function compare(b,seat){
 const i=seat-1,selection={};for(const arm of seat===1?['baseline','adaptive']:['adaptive','baseline'])selection[arm]=select(b,i,arm);
 const diagnostic=probe(b,i),foes=portfolio(b,1-i,6,true),held=[];
 for(const [j,n] of cfg.held.entries()){const reply=foes[j%foes.length],style=cfg.styles[j%3],cache=new Map();for(const x of Object.values(selection))if(!cache.has(x.command))cache.set(x.command,run(b,i,x.command,reply,n,cfg.heldDepth,style));held.push({seed:n,reply,style,baseline:cache.get(selection.baseline.command),adaptive:cache.get(selection.adaptive.command)});}
 return {selection,diagnostic,held};
}
function discover(row,seat,j){
 const n=cfg.discovery[j],i=seat-1,bring=cfg.oppBrings[(j+i)%cfg.oppBrings.length],teams=i?[row.team,ours]:[ours,row.team];
 const b=new sim.Battle({formatid:owner.format().id,seed:seed(n),send(){},p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])}});let requests=0,defaults=0;
 const count=()=>b.sides.map(s=>s.pokemon.filter(m=>m.hp&&!m.fainted).length);
 try{for(const [k,o] of (i?[bring,cfg.ownBring]:[cfg.ownBring,bring]).entries())if(!b.choose(b.sides[k].id,'team '+o))throw Error('Illegal bring');
 while(!b.ended&&requests<cfg.discoveryMax){const living=count(),state=b.sides[i].requestState;
  if(b.turn>=3&&(state==='move'&&Math.max(...living)<=2||state==='switch'&&Math.max(...living)<=3&&owner.legal(b,i).length>=2))return {b:owner.clone(b),meta:{seed:n,bring,turn:b.turn,requests,living,state,defaults,reached:true}};
  const pend=b.sides.map(s=>!!s.requestState),cmd=b.sides.map((s,k)=>!pend[k]?null:s.requestState==='move'?rankPairs(b,s,cfg.styles[(j+k+b.turn)%3])[0]?.choice||'default':'default');
  requests++;for(let k=0;k<2;k++)if(pend[k]&&!b.choose(b.sides[k].id,cmd[k])){defaults++;if(!b.choose(b.sides[k].id,'default'))throw Error('Discovery default failed');}
 }
 return {b:null,meta:{seed:n,bring,turn:b.turn,requests,living:count(),defaults,reached:false,reason:b.ended?'terminal before eligible board':'request cap'}};
 }finally{b.destroy();}
}
function trial(panelPath){
 const bytes=panelPath?fs.readFileSync(panelPath):null,raw=bytes&&bytes[0]===0x1f&&bytes[1]===0x8b?require('node:zlib').gunzipSync(bytes):bytes,panel=raw?JSON.parse(raw):null;
 if(panel&&(hsh(raw)!==require('../tests/fixtures/competitive/md-recovery-panel-v1.json').sha256||panel.rosters.length!==18))throw Error('Wrong sealed recovery panel');
 console.log(JSON.stringify({contract:cfg,source_sha256:hsh(fs.readFileSync(__filename)),panel_sha256:raw?hsh(raw):null,mode:panel?'public-roster-trajectories':'constructed'}));
 const rows=panel?panel.rosters:fixtures;
 for(const row of rows){if(panel&&!owner.team(row.team).valid)throw Error('Illegal public-assumed roster '+row.id);
  for(const seat of cfg.seats){let root=null,attempts=[];
   if(panel){for(let j=0;j<cfg.discovery.length;j++){const x=discover(row,seat,j);attempts.push(x.meta);if(x.b){root=x.b;break;}}}
   else root=make(row,seat);
   if(!root){console.log(JSON.stringify({case:row.id,seat,attempts,reached:false}));continue;}
   try{console.log(JSON.stringify({case:row.id,seat,attempts,reached:true,request:root.sides[seat-1].requestState,legal:owner.legal(root,seat-1).length,...compare(root,seat)}));}
   finally{root.destroy();}
  }
 }
}
module.exports={cfg,fixtures,run,select,probe,compare,discover};if(require.main===module)trial(process.argv[2]);
