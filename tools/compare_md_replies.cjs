'use strict'
// Postgame reply-conditioned controls. The archived decision policies never
// receive the moves, switches or targets injected here.
const fs=require('node:fs');
const path=require('node:path');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {createPosition,value}=require('../src/python/kirlia/simulator/live-model.cjs');
const owner=new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');
const folder=process.argv[2]||'out/md-revisions-final';
const cases={
  snow:{
    reply:[['earthpower',0],['protect']],
    actual:[['heatwave'],['hypervoice']],
    choices:[
      [['flashcannon',1],['hypervoice']],
      [['earthpower',1],['hypervoice']],
      [['earthpower',0],['moonblast',1]],
      [['protect'],['hypervoice']],
      [['protect'],['haze']],
      [['flashcannon',1],['haze']],
    ],
  },
  rain:{
    reply:[['switch','archaludon'],['muddywater','mega']],
    actual:[['flashcannon',0],['grassyglide',1]],
    choices:[
      [['switch','primarina'],['grassyglide',0]],
      [['switch','primarina'],['grassyglide',1]],
      [['switch','salamencemega'],['grassyglide',1]],
      [['protect'],['grassyglide',1]],
    ],
  }
};
function command(side,options){
  return options.map(([move,target],slot)=>{
    if(move==='switch'){
      const index=side.pokemon.findIndex(p=>p.species.id===target && !p.fainted && !p.isActive);
      if(index<0)return null;
      return 'switch '+(index+1);
    }
    const index=side.active[slot].moveSlots.findIndex(m=>m.id===move);
    if(index<0)return null;
    return 'move '+(index+1)+(Number.isInteger(target)?' '+(target+1):target==='mega'?' mega':'');
  });
}
for(const [label,case_] of Object.entries(cases)){
  if(process.argv[3] && label!==process.argv[3])continue;
  const {scenarios,ledger}=JSON.parse(fs.readFileSync(path.join(folder,label+'-position.json'),'utf8'));
  const rows=[case_.actual,...case_.choices].map(choice=>({choice,runs:0,heatranLost:0,partnerLost:0,
    opposingKOs:0,score:0,remainingBoost:0}));
  for(const [world,raw] of scenarios.entries()){
    const scenario=structuredClone(raw);
    for(const [slot,[move,target]] of case_.reply.entries()){
      if(move==='switch')continue;
      const set=scenario.opponent[slot];
      if(!set.moves.includes(move))set.moves=[...set.moves.slice(0,3),move];
      if(target==='mega')set.item='tatsugirinite';
    }
    const b=createPosition(owner,scenario,ledger,world);
    const opp=command(b.p2,case_.reply);
    const before=value(b,scenario.known_four);
    try{
      for(const r of rows){
        const own=command(b.p1,r.choice);
        if(own.includes(null)||opp.includes(null))continue;
        if(!owner.legal(b,0).includes(own.join(', '))||!owner.legal(b,1).includes(opp.join(', ')))continue;
        for(let seed=1;seed<=64;seed++){
          b.prng=new owner.sim.PRNG([131,373,819*seed,73*seed+5]);
          const w=owner.advanceBattle(b,[own.join(', '),opp.join(', ')]);
          try{
            r.runs++;
            r.heatranLost+=Number(w.p1.pokemon.find(p=>p.species.id==='heatran').fainted);
            r.partnerLost+=Number(w.p1.pokemon.find(p=>p.species.id===scenario.own[1].species).fainted);
            r.opposingKOs+=w.p2.pokemon.filter(p=>p.fainted).length;
            r.remainingBoost+=w.p2.pokemon[1].boosts.spa;
            r.score+=value(w,scenario.known_four)-before;
          }finally{w.destroy();}
        }
      }
    }finally{b.destroy();}
  }
  console.log(JSON.stringify({label,reply:case_.reply,results:rows.map(r=>({...r,mean:r.runs?r.score/r.runs:null}))}));
}
