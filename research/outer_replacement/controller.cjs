'use strict';
const {performance}=require('node:perf_hooks'),{publicLines,board,ruleCmd}=require('../../tools/offline_arena.cjs'),{buildSample,normalize}=require('../../tools/recovery_projection.cjs');
const {ClockWatchdog}=require('../../tools/clock_watchdog.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{owner}=require('../../tools/strategy_eval.cjs');
function packet(b,i,ownTeam,revision,legal,stock){
 const s=b.sides[i],req=s.activeRequest,force=req.forceSwitch;if(!force?.some(Boolean))return {reason:'not a replacement'};
 if(req.forceSwitch.some((v,k)=>v&&s.slotConditions?.[k]?.revivalblessing))return {reason:'native Revival Blessing is not an ordinary switch'};
 if(legal.length<2||legal.length>6)return {reason:'one option or menu exceeds 6'};
 const lines=publicLines(b),x=buildSample({b:{dex:b.dex,sides:i?[null,s]:[s,null]},i,ownTeam,revision,lines});
 if(!x.sample||x.unsupported)return {reason:x.unsupported||'public sample unavailable'};
 const t=x.sample,op=[...t.scenario.opponent,...t.scenario.bench.opponent];if(!op.length)return {reason:'no opponent public living identity'};const shown=Object.keys(t.ledger.pokemon.opponent).length;if(shown<2||shown>4)return {reason:'uncertain public identity count'};
 const seen=normalize(lines).raw,foe='p'+(2-i),dead=['a','b'].filter(k=>!seen[foe+k]||/^0(?:\/| |$)/.test(seen[foe+k].hp||''));if(dead.length&&(shown<4||t.scenario.bench.opponent.length))return {reason:'simultaneous opposing replacement not known'};
 if(t.scenario.allow_mega.own&&s.pokemon.some(m=>m.canMegaEvo)||t.scenario.allow_mega.opponent&&op.some(m=>m.item&&b.dex.items.get(m.item).megaStone))return {reason:'unmodeled remaining Mega option'};
 const encode=m=>({species:m.species.id,item:m.item,ability:m.ability,nature:m.set.nature,evs:{...m.set.evs},moves:m.moveSlots.map(x=>x.id),move_pp:Object.fromEntries(m.moveSlots.map(x=>[x.id,x.pp]))});
 t.scenario.own=s.active.map(encode);const ids=legal.map(c=>c.split(', ').map((z,slot)=>{if(z==='pass')return null;const n=/^switch (\d+)$/.exec(z);return n?s.pokemon[+n[1]-1]?.species.id:undefined;}));
 if(ids.some(a=>a.length!==2||a.some((z,k)=>force[k]?!z:!!z)))return {reason:'incomplete native slot map'};
 const idx=legal.indexOf(stock);if(idx<0)throw Error('stock command absent');return {ctx:{public_prefix:lines,seat:i,own_registration:ownTeam},sample:t,force,candidates:ids,anchor:idx};
}
async function start(arm){
 if(!['fixed','outer'].includes(arm))throw Error('unknown arm');
 const w=new ClockWatchdog({policyModule:require.resolve('./race.cjs')});await w.warm();
 return {close:()=>w.close(),async choose(b,i,reg,revision,{onFirst}={}){
  const t=performance.now(),probe=owner.clone(b);let legal,stock,q,first;try{legal=arenaLegal(owner,probe,i);stock=ruleCmd(probe,i,legal,board(publicLines(probe)));if(!legal.includes(stock))stock=legal[0];first=performance.now()-t;if(onFirst)onFirst({revision,choice:stock,firstMs:first});q=packet(probe,i,reg,revision,legal,stock);}finally{probe.destroy();}
  const r={stock,choice:stock,native:0,firstMs:first,menu:legal.length,changed:false,completed:false,attempted:!q.reason,reason:q.reason||null};
  if(!q.reason&&performance.now()<t+2750){
   const result=await w.decide({request:q,arm,stateRevision:revision,decisionStartedAt:t,deadlineAt:t+2950,legal,fallback:stock,options:{maxChoose:480,softMs:Math.max(1,t+2720-performance.now())},map:a=>legal[a?.[0]?.index],
    onIncumbent(e){if(w.isCurrent(revision)&&e.state_revision===revision&&performance.now()<t+2950&&legal.includes(e.choice)){r.stats=e.incumbent.stats;r.solverReason=e.incumbent.reason;if(e.incumbent.complete){r.choice=e.choice;r.completed=true;}}}
   });
   r.reason=result.completion?.reason||result.reason;r.native=result.nodes_observed_at_cutoff??0;r.cutoff=result.timed_out||false;r.cutoffLowerBound=!!result.node_count_lower_bound;
   if(r.native>480)throw Error('native cap');if(performance.now()>=t+3000)r.choice=stock;
  }
  r.changed=r.choice!==stock;r.finalMs=performance.now()-t;return r;
 }};
}
module.exports={packet,start};
