'use strict';

// Run only on the isolated search worker's reconstructed positions. The
// primary recommendation has already been published to the watchdog.
const {rankPairs} = require('./review-ranking.cjs');
const {personal} = require('./single-protect.cjs');
const entry = require('./switch-entry.cjs');
const {survival} = require('./survival-grid.cjs');
const {race,discovery,confirmation} = require('./terminal-race.cjs');
const {broaden} = require('./move-breadth.cjs');

function applicable(mode, scenario, turn) {
  if (mode==='survival' || mode==='switch-entry') {
    return turn>=1 && turn<=3 && scenario.own.length===2 && scenario.opponent.length===2;
  }
  if (!['winpath','broader'].includes(mode)) return false;
  const counts = ['own','opponent'].map(side=>scenario[side].length+(scenario.bench?.[side]?.length||0));
  return scenario.known_four?.own && scenario.known_four?.opponent &&
    counts.every(n=>n<=3) && counts[0]+counts[1]<=5;
}

function verify({owner,scenarios,ledger,screens,review,anchor,deadline,createPosition,liveChoices,
                 value,ownChoiceKey}) {
  const report={mode:review,complete:false,changed:false,nodes:0,worlds:[]};
  if (!scenarios.every(s=>applicable(review,s,ledger.turn))) {
    return {...report,reason:'Outside the selected review scope'};
  }
  const timeout=Error('Review budget exhausted');
  const check=()=>{
    if (performance.now()>=deadline || report.nodes>=478) throw timeout;
  };
  const shared=key=>screens.every(s=>s.commands.has(key));
  const incumbent=[...screens[0].commands].find(([,cmd])=>cmd===anchor)?.[0];
  if (!incumbent || !shared(incumbent)) return {...report,reason:'No common incumbent'};
  let selected;
  try {
    for (const [index,scenario] of scenarios.entries()) {
      check();
      const b=createPosition(owner,scenario,ledger,index,true);
      try {
        const cmd=screens[index].commands.get(incumbent);
        if (!cmd) return {...report,reason:'No common incumbent'};
        const legal=(position,i)=>liveChoices(owner,position,i,scenario,true);
        const score=position=>value(position,scenario.known_four);
        function order(position,i,menu,style) {
          const legalSet=new Set(menu);
          const ranked=rankPairs(position,position.sides[i],style).map(row=>row.choice).filter(c=>legalSet.has(c));
          return [...new Set([...ranked,...menu])];
        }
        function profile(i) {
          const menu=legal(b,i).filter(c=>i || shared(ownChoiceKey(b,c)));
          const ranked=order(b,i,menu,'aggressive');
          const cache=new Map();
          function parts(c) {
            if (cache.has(c)) return cache.get(c);
            const tags=c.split(', ').map((token,j)=>{
              const [kind,num,...rest]=token.split(' ');
              if (kind!=='move') return {pivot:kind==='switch'};
              const m=b.dex.moves.get(b.sides[i].activeRequest.active[j].moves[+num-1].id);
              const attack=m.category!=='Status' && !rest.some(x=>x==='-1'||x==='-2');
              return {attack,guard:personal.has(m.id)||m.id==='endure',
                tempo:['tailwind','trickroom'].includes(m.id),first:m.id==='fakeout',
                spread:attack&&['allAdjacent','allAdjacentFoes','all'].includes(m.target),
                screen:['wideguard','quickguard','followme','ragepowder'].includes(m.id)};
            });
            cache.set(c,tags);
            return tags;
          }
          return {ranked,parts,def:order(b,i,menu,'defensive'),heuristic:order(b,i,menu,'heuristic')};
        }

        // Select simultaneous commands before submitting either side.
        function command(x,i,style='heuristic') {
          if (!x.sides[i].requestState) return null;
          const menu=legal(x,i);
          if (menu.length<=1) return menu[0];
          if (x.sides[i].requestState==='switch') {
            // Prefer healthy replacements that resist visible opposing types.
            const side=x.sides[i];
            const score=cmd=>entry.entries(side,cmd).reduce((n,{mon})=>{
              let gain=2+.25*mon.hp/mon.maxhp;
              for (const rival of side.foe.active.filter(entry.alive)) {
                const edges=rival.species.types.map(type=>x.dex.getImmunity(type,mon) ?
                  2**x.dex.getEffectiveness(type,mon) : 0);
                gain-=.18*Math.max(0,...edges);
              }
              return n+gain;
            },0);
            return menu.map(cmd=>({cmd,v:score(cmd)})).sort((a,b)=>b.v-a.v)[0].cmd;
          }
          return order(x,i,menu,style)[0];
        }
        function play(x,pair) {
          check();
          const pending=x.sides.map(s=>!!s.requestState);
          report.nodes+=pending.filter(Boolean).length;
          if (report.nodes>478) throw timeout;
          for (const [i,ready] of pending.entries()) {
            if (ready && (!pair[i] || !x.choose(x.sides[i].id,pair[i]))) throw Error('Unresolved review choice');
          }
        }
        function settle(x) {
          let count=0;
          while (!x.ended && x.sides.some(s=>s.requestState==='switch')) {
            if (++count>8) throw Error('Replacement loop');
            play(x,[command(x,0),command(x,1)]);
          }
        }
        const tempo=x=>[...(x.p2.sideConditions.tailwind?['tailwind']:[]),
          ...(x.field.pseudoWeather.trickroom?['trickroom']:[])];
        const count=side=>side.pokemon.filter(entry.alive).length;
        function advance(root,row,column,sample) {
          check();
          const x=owner.clone(root);
          try {
            x.prng=new owner.sim.PRNG([1237,193+113*sample,593+31*sample,6221+79*sample]);
            const incoming=entry.entries(x.p1,row);
            const before=tempo(x);
            play(x,[row,column]);
            settle(x);
            if (!x.ended && x.turn!==root.turn+1) throw Error('Incomplete turn');
            return {own:count(root.p1)-count(x.p1),foe:count(root.p2)-count(x.p2),
              entryKOs:incoming.filter(e=>!entry.alive(e.mon)).length,
              newTempo:tempo(x).filter(t=>!before.includes(t)),v:score(x),state:JSON.stringify(x.toJSON())};
          } finally {x.destroy();}
        }
        function follow(cell) {
          check();
          const x=owner.sim.Battle.fromJSON(cell.state);
          try {
            if (x.ended) return cell.v;
            play(x,[command(x,0),command(x,1)]);
            settle(x);
            return score(x);
          } finally {x.destroy();}
        }
        const ours=profile(0), foe=profile(1);
        let best=cmd,margin=0,reason;
        const summary={};
        if (review==='survival' || review==='switch-entry') {
          const args={b,cmd,known:scenario.known_four,check,ours,opp:foe,advance,follow};
          const safety=survival(args);
          if (!safety) return {...report,reason:'No matched survival replies'};
          summary.survival=safety;
          best=safety.best;
          margin=safety.follow_delta || 0;
          reason='Early survival review reduced unanswered double knockouts in matched simulations.';
          if (review==='switch-entry' && best.includes('switch ')) {
            const exposed=entry.review({...args,foe,actor:cmd,cmd:best});
            summary.entry=exposed;
            if (exposed && exposed.best!==best) {
              best=exposed.best;
              margin=exposed.follow_delta;
              reason='Switch review found a safer line against attacks into the incoming slot.';
            }
          }
        } else {
          const attacks=ours.ranked;
          const legalRows=ours.ranked;
          const styles=[attacks,ours.heuristic,ours.def];
          const nominees=review==='broader' ? broaden(b,cmd,legalRows,styles) :
            legalRows.length<=5 ? [...new Set([cmd,...legalRows])] :
            [...new Set([cmd,attacks[0],ours.heuristic[0],ours.def.find(c=>c.includes('switch ')),ours.def[0]]
              .filter(Boolean))].slice(0,4);
          const result=race(nominees,cmd,(row,lane)=>{
            check();
            const x=owner.clone(b);
            try {
              x.prng=new owner.sim.PRNG([...lane.seed]);
              for (let phase=0;!x.ended && phase<18;phase++) {
                check();
                play(x,[phase===0?row:command(x,0,lane.own),command(x,1,lane.opponent)]);
              }
              return !x.ended ? null : x.winner===x.p1.name ? 1 : x.winner===x.p2.name ? 0 : .5;
            } finally {x.destroy();}
          });
          summary.terminal=result;
          best=result.best;
          margin=best===cmd ? 0 : result.alternative.reduce((sum,x,j)=>sum+x-result.baseline[j],0)/confirmation.length;
          reason='Endgame review improved confirmed terminal results across paired simulations.';
        }
        report.worlds.push(summary);
        const key=ownChoiceKey(b,best);
        if (!shared(key) || (selected && key!==selected)) return {...report,reason:'Scenarios disagree'};
        selected=key;
        report.margin=Math.min(report.margin??Infinity,margin);
        report.reason=key===incumbent ? 'Primary plan retained' : reason;
      } finally {b.destroy();}
    }
    check();
    return {...report,key:selected,complete:true,changed:selected!==incumbent};
  } catch (err) {
    return {...report,reason:err===timeout ? timeout.message : 'Review unavailable: '+err.message};
  }
}

module.exports={verify, applicable};
