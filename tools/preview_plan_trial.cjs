'use strict';
// Offline full-game continuation for preview research, not called by live advisor.
// Selection and evaluation are separate callers; both use real four-of-six rules.
const fs = require('node:fs');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {stream,style,command}=require('../src/python/kirlia/simulator/md_actions.cjs');
const actor=require('../src/python/kirlia/resources/md-manual-actor.json');
const owner=new Simulator('out/engine/md/upstream','gen9championsvgc2026regmd');

function simulate(own,foe,pick,order,seed,swap) {
  const agents=[0,1].map(i=>{
    const r=stream(seed*379+(i?7632:43215));
    return {name:i?'B':'A',team:structuredClone(i?foe:own),order:i?order:pick,r,style:style(r),
      actor:{policy:actor,sample:false,changed:0,decisions:0}};
  });
  if(swap) agents.reverse();
  const b=new owner.sim.Battle({formatid:owner.format().id,seed:[601,seed%65536,201,(1451*seed)%65536],
    p1:agents[0],p2:agents[1],send(){}});
  function step(commands) {
    const pending=b.sides.map(s=>!!s.requestState);
    for(let i=0;i<2;i++) if(pending[i]&&!b.choose(b.sides[i].id,commands[i]))
      throw Error(b.sides[i].choice.error||'Illegal command');
  }
  try {
    step(agents.map(a=>'team '+a.order));
    for(let n=0;!b.ended&&n<100;n++) step(b.sides.map((s,i)=>{
      const a=agents[i];
      return s.requestState ? command(b,s,a.r,a.style,a.actor) : null;
    }));
    return {score:!b.ended?null:b.winner==='A'?1:b.winner==='B'?0:.5,turns:b.turn};
  } finally { b.destroy(); }
}
function games(own,worlds,picks,seeds) {
  const rows=[];
  for(const [world,{team,order}] of worlds.entries()) for(const [plan,pick] of picks.entries())
    for(const seed of seeds) for(const swap of [false,true]) {
      const start=performance.now(),row={world,plan,pick,order,seed,swap};
      try { Object.assign(row,simulate(own,team,pick,String(order),seed,swap)); }
      catch(e){row.score=null;row.error=e.message;}
      row.ms=performance.now()-start;rows.push(row);
    }
  return rows;
}
if(require.main===module) {
  const {own,worlds,picks,seeds}=JSON.parse(fs.readFileSync(0,'utf8'));
  // No fixture pathname, archetype label, or withheld sheet enters selection.
  process.stdout.write(JSON.stringify(games(own,worlds,picks,seeds)));
}
module.exports={simulate,games};
