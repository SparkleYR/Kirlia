'use strict';
// RESEARCH ONLY. No imports from any phone/serving path. This API accepts a local native
// Showdown Battle, never a capture, replay of an unfinished match, or a network address.
const {performance}=require('node:perf_hooks');
const {owner,sim,rankPairs}=require('./strategy_eval.cjs');
const {arenaLegal}=require('./recovery_menu.cjs');
const {previewCmd,publicLines,board}=require('./offline_arena.cjs');
const {command,stream,style}=require('../src/python/kirlia/simulator/md_actions.cjs');
const alive=p=>p&&!p.fainted&&p.hp>0,now=()=>performance.now();
function mix(a,b){a=(a^b)>>>0;a=Math.imul(a^(a>>>16),0x45d9f3b);return (a^(a>>>16))>>>0;}
function vector(x){const r=stream(x);return Array.from({length:4},()=>Math.floor(r()*65536));}
function snapshot(b){
 if(b.format.id!=='gen9championsvgc2026regmd'||b.ended)throw Error('Expected a pending local M-D game');
 // Never inspect an opponent command. A mid-turn pivot can leave previously
 // committed private commands in the queue. Abstain on these requests instead.
 if(b.sides.some(s=>s.choice.actions.length)||b.queue.list.some(e=>e.choice!=='start'))return null;
 // Native serializer normally reads the real PRNG and initial seed, and logs include
 // the engine initialization input. Shadow all three BEFORE serialization.
 const clean=new Proxy(b,{get(t,k,r){
   if(k==='prng')return {getSeed:()=>'11,19,31,47'};
   if(k==='prngSeed')return '11,19,31,47';
   if(k==='inputLog'||k==='messageLog')return [];
   return Reflect.get(t,k,r);
 }});
 const state=clean.toJSON();
 return JSON.stringify(state);
}
function load(bytes,seed){const s=JSON.parse(bytes);s.prng=s.prngSeed=vector(seed).join(',');let b=sim.Battle.fromJSON(s);b.send=()=>{};return b;}
const uniq=a=>[...new Set(a)],guard=/^(protect|detect|spikyshield|silktrap|kingsshield|banefulbunker|wideguard|quickguard)$/;
function info(s,cmd){
 const parts=cmd.split(', '),ids=parts.map((p,i)=>p.startsWith('move ')?s.activeRequest.active[i].moves[+p.split(' ')[1]-1].id:p.split(' ')[0]);
 const targets=parts.map(p=>(p.match(/ ([-]?[12])(?: mega[xy]?)?$/)||[])[1]);
 const family=ids.includes('haze')?'haze':ids.some(x=>/^(tailwind|trickroom|icywind|electroweb)$/.test(x))?'tempo':ids.includes('switch')?'switch':
 ids.includes('fakeout')?'fake':ids.some(x=>guard.test(x))?'guard':ids.some(x=>/^(grassyglide|extremespeed|suckerpunch|bulletpunch|iceshard|aquajet)$/.test(x))?'priority':'attack';
 return {family,ids,parts,targets};
}
function edge(b,type,p){return b.dex.getImmunity(type,p)?2**b.dex.getEffectiveness(type,p):0;}
function matchup(b,a,z){
 return Math.max(.1,...a.moveSlots.map(m=>b.dex.moves.get(m.id)).filter(m=>m.category!=='Status').map(m=>{
  let type=m.type;if(type==='Normal'&&a.hasAbility('aerilate'))type='Flying';if(m.flags.sound&&a.hasAbility('liquidvoice'))type='Water';
  return Math.min(4,edge(b,type,z))*(a.hasType(type)?1.5:1)*Math.min(1.5,(m.basePower||60)/90);
 }));
}
function previewRows(b,i,legal){
 const own=b.sides[i].pokemon,foe=b.sides[1-i].pokemon;
 const M=own.map(p=>foe.map(q=>matchup(b,p,q)-.75*matchup(b,q,p)));
 const speed=p=>p.moveSlots.some(m=>/^(tailwind|trickroom|icywind|electroweb)$/.test(m.id));
 const support=p=>p.moveSlots.some(m=>/^(fakeout|followme|ragepowder)$/.test(m.id));
 const scores=legal.map(c=>{const [a,z,d,e]=[...c.slice(5)].map(k=>+k-1);
  const covers=foe.map((_,j)=>Math.max(M[a][j],M[z][j])+Math.min(M[a][j],M[z][j])*.24+Math.max(M[d][j],M[e][j])*.32);
  return {c,s: covers.reduce((x,y)=>x+y)/6+Math.min(...covers)*.35+.2*Number(speed(own[a])&&support(own[z])||speed(own[z])&&support(own[a]))};
 }).sort((a,z)=>z.s-a.s||a.c.localeCompare(z.c));
 const pub=previewCmd(b,i,board(publicLines(b))),ret=[pub],seen=new Set([sig(pub)]);
 function sig(c){return [...c.slice(5,7)].sort().join('')+'/'+[...c.slice(7)].sort().join('');}
 for(const row of scores){let k=sig(row.c);if(!seen.has(k)){seen.add(k);ret.push(row.c);}}
 return ret.filter(c=>legal.includes(c));
}
function portfolio(b,i,menu,rng,anchor){
 if(!menu.length)return [null];
 const s=b.sides[i],set=new Set(menu),ret=[];
 function add(c){if(set.has(c)&&!ret.includes(c))ret.push(c);}
 add(anchor);
 if(s.requestState==='teampreview'){for(const c of previewRows(b,i,menu))add(c);return ret;}
 if(s.requestState==='switch'){const setScore=c=>c.split(', ').reduce((a,p)=>{if(!p.startsWith('switch'))return a;let m=s.pokemon[+p.split(' ')[1]-1];return a+(m.fainted?1:m.hp/m.maxhp)*.35+s.foe.active.filter(alive).reduce((v,q)=>v+matchup(b,m,q)-.8*matchup(b,q,m),0);},0);
   menu.slice().sort((x,y)=>setScore(y)-setScore(x)||x.localeCompare(y)).forEach(add);return ret;}
 const score=new Map(),vote=new Map(),hist=new Map();
 // Only historically observed moves by these actual species contribute the
 // empirical term. No actual simultaneous choices are passed to this model.
 const active={};
 for(const l of publicLines(b)){const [,k,who,move]=l.split('|'),loc=who?.slice(0,3);if(!loc)continue;
   if(['switch','drag','replace','detailschange','-formechange'].includes(k))active[loc]=sim.toID(move?.split(',')[0]||'');
   if(k==='move'&&loc.startsWith(s.id)&&active[loc]){let h=active[loc]+':'+sim.toID(move);hist.set(h,(hist.get(h)||0)+1);}
 }
 for(const kind of ['heuristic','aggressive','defensive']){let n=0;for(const r of rankPairs(b,s,kind,{})){if(!set.has(r.choice))continue;
  score.set(r.choice,Math.max(score.get(r.choice)||0,1/(1+n*.12)));if(++n>=28)break;}}
 for(let n=0;n<10;n++){const c=command(b,s,rng,style(rng));if(set.has(c))vote.set(c,(vote.get(c)||0)+1);}
 const boosted=s.foe.active.filter(alive).some(m=>Object.values(m.boosts).some(x=>x>=2));
 const needTempo=!s.sideConditions.tailwind&&!b.field.pseudoWeather.trickroom&&s.active.filter(alive).some(p=>s.foe.active.filter(alive).some(q=>p.getStat('spe')<q.getStat('spe')));
 const records=menu.map(c=>{const d=info(s,c);let observed=0;for(let j=0;j<d.ids.length;j++)observed+=Math.min(2,hist.get((s.active[j]?.species.id||'')+':'+d.ids[j])||0);
  const omit=d.parts.some((p,j)=>d.ids[j]==='fakeout'&&s.active[j]?.activeMoveActions>0||d.ids[j]==='haze'&&!boosted||p.startsWith('move ')&&p.split(' ').slice(2).some(x=>x==='-1'||x==='-2')&&b.dex.moves.get(d.ids[j]).category!=='Status');
  return {c,d,score:(score.get(c)||0)+.11*(vote.get(c)||0)+.07*observed+(boosted&&d.family==='haze'?.85:0)+(needTempo&&d.family==='tempo'?.16:0)-(omit?2:0)};
 }).sort((x,y)=>y.score-x.score||x.c.localeCompare(y.c));
 add(records[0].c);
 // Cover actually different policies (pause/attack/switch/tempo), not syntax-only variants.
 const fam=new Set(ret.map(c=>info(s,c).family));
 for(const r of records)if(!fam.has(r.d.family)&&r.score>0){fam.add(r.d.family);add(r.c);}
 for(const r of records)add(r.c);
 return ret;
}
const STOP=Symbol('budget');
function play(bytes,i,choice,reply,seed,budget){
 const b=load(bytes,seed),r=b.sides.map((_,j)=>stream(mix(seed,j+0xd47))),styles=r.map(style);
 try{
  function apply(cmds){if(now()>=budget.end||budget.transitions>=budget.ts)throw STOP;
   const req=b.sides.map(s=>!!s.requestState);if(budget.calls+req.filter(Boolean).length>budget.cap)throw STOP;
   budget.transitions++;
   for(let j=0;j<2;j++)if(req[j]){budget.calls++;if(!b.choose(b.sides[j].id,cmds[j])){
    if(budget.calls>=budget.cap)throw STOP;budget.calls++;budget.repairs++;
    if(!b.choose(b.sides[j].id,'default'))throw Error('Invalid rollout and native default: '+cmds[j]);
   }}
  }
  apply(i?[reply,choice]:[choice,reply]);
  while(!b.ended){if(now()>=budget.end||budget.transitions>=budget.ts)throw STOP;
   const cmds=b.sides.map((s,j)=>s.requestState?command(b,s,r[j],styles[j]):null);apply(cmds);
  }
  return !b.winner?0.5:b.winner===b.sides[i].name?1:0;
 }finally{b.destroy();}
}
function decide(b,i,legal,{actorChoice,seed,deadline,maxTransitions=240,maxNativeCalls=480,mode='robust'}={}){
 if(!['empirical','robust'].includes(mode)||![0,1].includes(i)||!Number.isInteger(seed)||!Number.isFinite(deadline)||!Number.isInteger(maxTransitions)||maxTransitions<0||!Number.isInteger(maxNativeCalls)||maxNativeCalls<0||!legal.includes(actorChoice))throw Error('Invalid bounded experiment inputs');
 const t=now(),end=deadline-15,r={choice:actorChoice,mode,stage:'incumbent',start_legal:legal.length,opponent_legal:0,candidates:[],replies:[],completed_blocks:0,terminal_rollouts:0,unpaired_terminal_rollouts:0,transitions:0,native_calls:0,rollout_repairs:0};
 const done=reason=>({...r,reason,elapsed_ms:now()-t});
 if(end<=t||!maxTransitions||!maxNativeCalls)return done('no budget');
 const bytes=snapshot(b);if(!bytes)return done('pending actions withheld');
 const root=load(bytes,mix(seed,277)),budget={end,ts:maxTransitions,cap:maxNativeCalls,transitions:0,calls:0,repairs:0};
 try{
  const rng=stream(mix(seed,2111)),own=arenaLegal(owner,root,i),opp=arenaLegal(owner,root,1-i);if(!own.includes(actorChoice))throw Error('Mapped anchor absent');
  r.opponent_legal=opp.length;
  const rows=portfolio(root,i,own,rng,actorChoice).slice(0,4),cols=portfolio(root,1-i,opp,rng,null).slice(0,4);
  r.candidates=rows;r.replies=cols;r.grid=rows.map(()=>[]);if(rows.length===1)return done('only one action');
  const score=(a)=>{const avg=a.reduce((v,x)=>v+x,0)/a.length;const blocks=[a.filter((_,j)=>!(j%2)),a.filter((_,j)=>j%2)].filter(x=>x.length).map(x=>x.reduce((s,v)=>s+v,0)/x.length);
    return mode==='empirical'?avg:.65*avg+.35*Math.min(...blocks);};
  for(let k=0;k<48;k++){
   // Paired independent RNG; every candidate gets precisely the same enemy
   // command, rollout policies and pre-transition random seed in one block.
   // Stratify plausible greedy and tactical alternatives, rather than revealing
   // the real opponent action. Tails after four candidates are not exhaustive.
   const j=k%2===0?0:Math.min(cols.length-1,1+Math.floor(rng()*Math.max(1,cols.length-1)));
   const st=mix(seed,k+1777),pay=[];for(const c of rows){const y=play(bytes,i,c,cols[j],st,budget);pay.push(y);r.terminal_rollouts++;}
   if(now()>=end)throw STOP;
   for(let a=0;a<rows.length;a++)r.grid[a].push(pay[a]);r.completed_blocks++;
   if(r.completed_blocks>=2){const vals=r.grid.map(score);let winner=0;
    for(let a=1;a<rows.length;a++)if(vals[a]>vals[winner]+.00001)winner=a;
    r.choice=rows[winner];r.stage='completed terminal blocks';}
  }
 }catch(e){if(e!==STOP)throw e;}finally{root.destroy();r.transitions=budget.transitions;r.native_calls=budget.calls;r.rollout_repairs=budget.repairs;r.unpaired_terminal_rollouts=r.terminal_rollouts-r.completed_blocks*r.candidates.length;}
 return done(r.completed_blocks?'budgeted terminal comparisons':'no complete comparison');
}
module.exports={decide,snapshot,load,portfolio};
