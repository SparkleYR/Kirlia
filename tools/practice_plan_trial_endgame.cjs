'use strict';
// Synthetic fully specified endgame experiment only. Never accepts a device,
// external position file, replay or prediction request. Disjoint RNG streams.
const {performance}=require('node:perf_hooks');
const {spawnSync}=require('node:child_process');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {createPosition,analyzeLive}=require('../src/python/kirlia/simulator/live-model.cjs');
const {rollout,choose}=require('./bench_endgame.cjs');
const owner=new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');
const mon=(species,ability,moves,nature,evs)=>({species,ability,moves,nature,evs});
const fixtures=[
 ['fire-water',[mon('heatran','flashfire',['earthpower','protect'],'Modest',{spa:32,hp:32})],[mon('milotic','competitive',['scald','protect'],'Modest',{spa:32,hp:32})],[.49],[.31]],
 ['grass-water',[mon('rillaboom','grassysurge',['woodhammer','protect'],'Adamant',{atk:32,hp:32})],[mon('pelipper','drizzle',['weatherball','protect'],'Modest',{spa:32,spe:32})],[.24],[.38]],
 ['dragon-fairy',[mon('garchomp','roughskin',['earthquake','protect'],'Jolly',{atk:32,spe:32})],[mon('primarina','liquidvoice',['moonblast','protect'],'Modest',{spa:32,hp:32})],[.87],[.28]],
 ['paired-guard',[mon('heatran','flashfire',['heatwave','protect'],'Modest',{spa:32,hp:32}),mon('primarina','liquidvoice',['hypervoice','protect'],'Modest',{spa:32,hp:32})],[mon('pelipper','drizzle',['hurricane','protect'],'Modest',{spa:32,spe:32}),mon('arcanine','intimidate',['snarl','protect'],'Calm',{hp:32,spd:32})],[.45,.8],[.3,.6]],
 ['water-steel',[mon('primarina','liquidvoice',['moonblast','protect'],'Modest',{spa:32,hp:32})],[mon('heatran','flashfire',['flashcannon','protect'],'Modest',{spa:32,hp:32})],[.21],[.19]],
];
const seeds=[65011,65027,65033,65053,65063,65071];
const deadline=5000;
function position(f,swap=false){
 const [,a,b,ah,bh]=f;
 const scenario={own:swap?b:a,opponent:swap?a:b,known_four:{own:true,opponent:true},allow_mega:{own:false,opponent:false},use_actor:true};
 const ledger={turn:8,pokemon:{own:{},opponent:{}}};
 for (const [k,m,h] of [['own',scenario.own,swap?bh:ah],['opponent',scenario.opponent,swap?ah:bh]])
  m.forEach((x,i)=>ledger.pokemon[k][x.species]={hp:h[i],active_turns:2,was_active:true});
 return {scenario,ledger};
}
function worker(index,arm){
 const {scenario,ledger}=position(fixtures[index]), b=createPosition(owner,scenario,ledger);
 try{
  const legal=owner.legal(b,0);
  const r=arm==='reference'?analyzeLive(owner,{scenarios:[scenario],ledger,depth:2}):choose(b,0);
  const c=arm==='reference'?r.recommendations[0]?.choice:r.command;
  if(!legal.includes(c))throw Error('No valid action');
  console.log(JSON.stringify({command:c,nodes:r.nodes??null}));
 }finally{b.destroy();}
}
function experiment(){
 for(const [i,f] of fixtures.entries()){
  for(const swap of [false,true]){
   const {scenario,ledger}=position(f,swap),b=createPosition(owner,scenario,ledger),focus=swap?1:0;
   const canonical=position(f),base=createPosition(owner,canonical.scenario,canonical.ledger);
   const legal=owner.legal(b,focus),canonicalLegal=owner.legal(base,0);base.destroy();
   if(JSON.stringify([...legal].sort())!==JSON.stringify([...canonicalLegal].sort()))throw Error('Seat-specific canonical legal mapping differs');
   const fallback=canonicalLegal[0],arms=swap?['terminal','reference']:['reference','terminal'];
   try{
    const selection={};
    for(const arm of arms){
     // Both policies evaluate canonical practice POV; the mapped command is
     // explicitly checked against the correct seat's actual legal set.
     // Identical cold-start deadline and deterministic legal fallback. No
     // result from a process returning after the cutoff is ever accepted.
     const started=performance.now();
     const child=spawnSync(process.execPath,[__filename,'--worker',String(i),arm],{encoding:'utf8',timeout:deadline,killSignal:'SIGKILL'});
     const elapsed=performance.now()-started;
     let r=null,error=Boolean(child.error||child.status!==0);
     if(!error&&elapsed<deadline){try{r=JSON.parse(child.stdout);}catch{error=true;}}
     if(error&&child.error?.code!=='ETIMEDOUT')throw Error(child.stderr||child.error);
     if(r&&!legal.includes(r.command))throw Error('Canonical command is not legal in requested seat');
     const accepted=Boolean(r);
     selection[arm]={command:accepted?r.command:fallback,elapsed,first_valid_ms:accepted?elapsed:null,fallback:!accepted,nodes:accepted?r.nodes:null};
    }
    const outcomes=seeds.map(seed=>({seed,...Object.fromEntries(Object.entries(selection).map(([arm,r])=>[arm,rollout(b,r.command,seed,focus,null,false).outcome]))}));
    console.log(JSON.stringify({id:f[0],swap,selection,outcomes}));
   }finally{b.destroy();}
  }
 }
}
if(require.main===module){
 if(process.argv.includes('--worker'))worker(Number(process.argv[3]),process.argv[4]);
 else experiment();
}

module.exports={fixtures,position};
