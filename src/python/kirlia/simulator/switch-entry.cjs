'use strict';
// Hypothetical simulator worlds only. Snapshot the entrant object BEFORE the
// native switch: a post-turn slot may already contain a replacement.
const bits=c=>c.split(', ').map(x=>x.split(' '));
function entries(side,cmd){
 return bits(cmd).flatMap(([kind,num],slot)=>kind==='switch'?[{slot,mon:side.pokemon[Number(num)-1]}]:[]);
}
const alive=m=>m&&!m.fainted&&m.hp>0;
const uniq=a=>[...new Set(a.filter(Boolean))];
// Screening only, never an estimate of damage or probability. Select an
// exposed-slot attack and couple it to a plausible action from the partner.
// Native branch subsequently resolves order, spread, immunities and damage.
function exposureReplies(b,foe,entry){
 const side=b.p2, tags=new Map();
 function tag(p,slot){
  const k=slot+' '+p.join(' ');if(tags.has(k))return tags.get(k);
  const [kind,num,...opts]=p, m=kind==='move'&&b.dex.moves.get(side.activeRequest.active[slot].moves[+num-1].id);
  const loc=Number(opts.find(z=>/^-?[12]$/.test(z))||0);
  const hit=m&&m.category!=='Status'&&loc>=0;
  const spread=m&&['allAdjacent','allAdjacentFoes','all'].includes(m.target);
  let threat=0;
  if(hit)for(const e of entry){
   if(!spread&&loc!==e.slot+1)continue;
   const eff=b.dex.getImmunity(m.type,e.mon)?2**b.dex.getEffectiveness(m.type,e.mon):0;
   // No fictional changed targets for a move aimed at the other slot.
   const gain=(m.basePower||45)*(side.active[slot].hasType(m.type)?1.5:1)*eff;
   threat=Math.max(threat,gain);
  }
  const v={threat,hit};tags.set(k,v);return v;
 }
 const top=[null,null],score=[0,0];
 for(const c of foe.ranked){const z=bits(c).map(tag);
  for(const j of [0,1])if(z[j].threat>score[j]&&z[1-j]?.hit){
   top[j]=c;score[j]=z[j].threat;
  }
 }
 return uniq([foe.ranked[0],...top,foe.def.find(c=>foe.parts(c).some(x=>x.guard)&&foe.parts(c).some(x=>x.attack))]);
}
function alternatives(ours,cmd,actor){
 const parts=cmd.split(', '),res=[actor];
 for(const {slot} of parts.flatMap((p,slot)=>p.startsWith('switch ')?[{slot}]:[])){
  const k=1-slot;
  const same=ours.ranked.filter(c=>c.split(', ')[k]===parts[k]);
  res.push(same.find(c=>ours.parts(c)[slot].attack));
  res.push(same.find(c=>ours.parts(c)[slot].pivot&&c!==cmd));
 }
 res.push(ours.ranked[0],ours.def.find(c=>ours.parts(c).some(x=>x.guard)&&ours.parts(c).some(x=>x.attack)));
 return uniq(res).filter(x=>x!==cmd).slice(0,4);
}
const harm=z=>z.entryKOs>0&&z.own>z.foe;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
function dominates(base,alt){
 // Never merely exchange one sacrificed ally for another, give up a KO or
 // concede opposing speed control to cosmetically keep a particular mon.
 return base.some((p,i)=>harm(p)&&alt[i].own<p.own)&&alt.every((p,i)=>
  p.own<=base[i].own&&p.foe>=base[i].foe&&(!harm(p)||harm(base[i]))&&
  !p.newTempo.some(t=>!base[i].newTempo.includes(t)));
}
function review({b,cmd,actor,known,check,ours,foe,advance,follow}){
 const es=entries(b.p1,cmd);if(!es.length)return null;
 const cols=exposureReplies(b,foe,es),branches=cols.flatMap(col=>[0,1].map(seed=>({col,seed})));
 const run=row=>branches.map(({col,seed})=>advance(b,row,col,seed,known,check));
 const base=run(cmd),bad=base.filter(harm).length,verdict={evaluated:branches.length,uncompensated:bad,best:cmd,comparisons:0};
 if(!bad)return verdict;
 const pool=alternatives(ours,cmd,actor);
 const score=a=>.65*mean(a)+.35*Math.min(...a);
 const baseScore=score(base.map(x=>x.v));
 let win=null;
 for(const row of pool){const grid=run(row);verdict.comparisons++;verdict.evaluated+=branches.length;
  const delta=score(grid.map(x=>x.v))-baseScore;
  if(dominates(base,grid)&&delta>.10&&(!win||delta>win.delta))win={row,grid,delta};
 }
 if(!win)return verdict;
 const continuation=score(win.grid.map(c=>follow(c,known,check)))-score(base.map(c=>follow(c,known,check)));
 verdict.evaluated+=2*branches.length;
 if(continuation>.05)Object.assign(verdict,{best:win.row,root_delta:win.delta,follow_delta:continuation,alternative_uncompensated:win.grid.filter(harm).length});
 return verdict;
}
module.exports={entries,alive,exposureReplies,alternatives,harm,dominates,review};
