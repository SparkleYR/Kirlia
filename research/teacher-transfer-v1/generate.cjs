'use strict';
// OFFLINE SYNTHETIC DATA. This CLI imports no public tournament panel, footage,
// user traces, network sources or completed test results. Frozen teacher used
// only after synthetic authoritative replay / exact public alternate checks.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,step}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{publicLines,previewCmd,ruleCmd,board}=require('../../tools/offline_arena.cjs');
const {stream}=require('../../src/python/kirlia/simulator/md_actions.cjs'),stock=require('../../tools/recovery_slot_remap_bot.cjs'),oracle=require('../../tools/oracle_teacher_v2.cjs');
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'), id=x=>sim.toID(x),root=path.resolve(__dirname);
const cfg={schema:'teacher-transfer-1',base:'4988660a70ea60b416a34816a17a4d69d385ec79',simulator:'362d3972f02ecc7a1cf69de7d4415e37754202df',teacher_sha:'1a42751d5c38c10b61c21912eb261a53fad5a33c3cab7fc6a6cfd712e9fa194b',groups:48,training:32,calibrate:8,evaluate:8,maxPhases:100,maxPositionsPerSeat:2,deadlineMs:18000,maxTransitions:1440,maxNativeCalls:2880,minimumBlocks:8,minDelta:.125,minNetWins:3};
function shuffle(a,r){a=[...a];for(let j=a.length-1;j>0;j--){let k=Math.floor(r()*(j+1));[a[j],a[k]]=[a[k],a[j]];}return a;}
const key4=team=>team.map(m=>id(owner.sim.Dex.mod('champions').species.get(m.species).baseSpecies)).sort().join('/');
function fours(team){const r=[];for(let a=0;a<3;a++)for(let b=a+1;b<4;b++)for(let c=b+1;c<5;c++)for(let d=c+1;d<6;d++)r.push(key4([team[a],team[b],team[c],team[d]]));return r;}
function manifest(){
 const rows=require('../../tests/fixtures/competitive/md-synthetic-v1.json').rosters.filter(x=>x.split==='development'),pool=[...new Map(rows.flatMap(x=>x.team).map(m=>[sha(m),m])).values()];
 const seen=new Set(),r=stream(791159),groups=[];
 for(let g=0;g<cfg.groups;g++){
  const target=[rows[(g*7)%rows.length],rows[(g*7+3+Math.floor(g/10))%rows.length]],teams=[];
  for(const src of target){let picked=null;
   for(let attempt=0;attempt<5000&&!picked;attempt++){
    const species=new Set(),items=new Set(),sets=[],core=attempt<400?src.team.slice(0,2):[];
    for(const m of [...core,...shuffle(pool,r)]){if(sets.length===6)break;const sp=id(owner.sim.Dex.mod('champions').species.get(m.species).baseSpecies),it=id(m.item||'');
      if(species.has(sp)||it&&items.has(it))continue;species.add(sp);if(it)items.add(it);sets.push(structuredClone(m));}
    if(sets.length!==6||!owner.team(sets).valid)continue;const f=fours(sets);if(f.some(k=>seen.has(k)))continue;
    f.forEach(k=>seen.add(k));picked=sets;
   }if(!picked)throw Error('cannot fill unique synthetic roster');teams.push(picked);
  }
  groups.push({id:g,split:g<cfg.training?'train':g<cfg.training+cfg.calibrate?'calibrate':'evaluate',teams,sourceArchetypes:target.map(x=>x.archetype),seed:23701+g*101,bring_seed:840312+g*131,query_seed:790319+g*601});
 }
 return {cfg,groups,selected_four_count:seen.size};
}
function create(regs,seed){return new sim.Battle({formatid:owner.format().id,seed:[881,seed,941,seed*1703%65536],send(){},p1:{name:'A',team:structuredClone(regs[0])},p2:{name:'B',team:structuredClone(regs[1])}});}
function ownView(side){
 const pokemon=side.pokemon.map(m=>({species:m.species.id,baseSpecies:m.baseSpecies.id,types:[...m.getTypes()],hp:m.hp/m.maxhp,maxhp:m.maxhp,alive:!m.fainted&&m.hp>0,status:m.status,ability:m.ability,item:m.item,
 boosts:{...m.boosts},storedStats:{...m.storedStats},moves:m.moveSlots.map(x=>({id:x.id,pp:x.pp,maxpp:x.maxpp})),commanding:!!m.volatiles.commanding,fresh:m.activeMoveActions===0,stall:!!m.volatiles.stall,level:m.level,active:!!m.isActive}));
 const active_slots=side.active.map(m=>m?side.pokemon.indexOf(m):null),active_moves=side.activeRequest.active?.map(a=>a?.moves.map(m=>({id:m.id,pp:m.pp,maxpp:m.maxpp,disabled:!!m.disabled,target:m.target}))||null)||[];
 return {pokemon,active_slots,active_moves,request_state:side.requestState};
}
function context(b,seat,registration){const pub=publicLines(b);if(pub.some(l=>/^\|(win|tie|split)\|/.test(l)||l==='|tie'))throw Error('Nonterminal declassified prefix only');
 const legal=arenaLegal(owner,b,seat),ctx={seat,public_prefix:pub,own_registration:structuredClone(registration),own:ownView(b.sides[seat])};
 return {ctx,legal,digest:sha([ctx,b.sides[seat].activeRequest,[...legal].sort()])};
}
function replay(regs,seed,steps){
 const b=create(regs,seed);try{for(const cs of steps){if(b.ended)throw Error('ended before intervention');for(let j=0;j<2;j++){const s=b.sides[j];if(s.requestState!==''&&!!s.requestState){if(!arenaLegal(owner,b,j).includes(cs[j]))throw Error('different legal prefix');}else if(cs[j]!=null)throw Error('different phase');}step(b,cs);}return b;
 }catch(e){b.destroy();return null;}
}
async function build(g,dir){
 const file=path.join(dir,'prefix-'+g.id+'.json');if(fs.existsSync(file))throw Error('existing prefix result');
 const b=create(g.teams,g.seed),bots=await Promise.all([0,1].map(i=>stock.start({'bot-side':i?'opponent':'trainer'}))),steps=[],bySeat=[[],[]];let error=null;
 try{
  for(let rev=0;!b.ended&&rev<cfg.maxPhases;rev++){
   const cmds=[null,null],phase=b.sides.map(s=>s.requestState||''),pub=board(publicLines(b));
   for(let i=0;i<2;i++){
    if(!phase[i])continue;const legal=arenaLegal(owner,b,i),started=performance.now();
    cmds[i]=phase[i]==='teampreview'?previewCmd(b,i,pub):phase[i]==='switch'?ruleCmd(b,i,legal,pub):await bots[i].choose(b,g.teams,rev,started,legal);
    if(!legal.includes(cmds[i]))throw Error('unknown public command');
    if(phase[i]==='move'&&phase[1-i]==='move'&&legal.length>1&&oracle.snapshot(b)&&!bots[i].journal.at(-1)?.generic_fallback){
      // The actor command is captured here before either actual simultaneous command
      // is submitted. Do not retain the opposing command for teacher computation.
      const d=context(b,i,g.teams[i]);bySeat[i].push({rev,turn:b.turn,seat:i,actor:cmds[i],context_sha:d.digest,nlegal:legal.length,actor_native_calls:bots[i].journal.at(-1)?.native_calls||0});
    }
   }
   step(b,cmds);steps.push(cmds);
  }
  if(!b.ended)throw Error('incomplete at phase ceiling');
  const v=replay(g.teams,g.seed,steps);if(!v)throw Error('prefix replay failed');try{if(sha(publicLines(b))!==sha(publicLines(v))||b.winner!==v.winner)throw Error('authoritative replay mismatch');}finally{v.destroy();}
 }catch(e){error=String(e.message);}finally{b.destroy();await Promise.all(bots.map(z=>z.close()));}
 // Deterministic selection independent of outcomes: earliest eligible and a
 // position near the midpoint of eligible joint moves in a seat's own prefix.
 // Also emit missing-cell status for short/unsupported games.
 const selected=bySeat.flatMap(xs=>xs.length?[xs[0],...(xs.length>=2?[xs[Math.max(1,Math.floor(xs.length*.65))]]:[])]:[]);
 fs.writeFileSync(file,JSON.stringify({id:g.id,split:g.split,prefix_ok:!error,error,steps:!error?steps:[],selected:!error?selected:[],eligible_counts:bySeat.map(x=>x.length)}),{flag:'wx'});
 return {id:g.id,ok:!error,selected:error?0:selected.length,error};
}
function alternate(g,steps,seat,baseDigest){
 const foe=1-seat,orig=steps[0][foe].slice(5).split('').map(Number),orders=[],all=[1,2,3,4,5,6];
 // Prefer alternate *actual selected four*, keeping public lead order. Then a
 // hidden item hypothesis, then a legal concealed stat-point reallocation.
 for(const slot of [3,2])for(const candidate of all.filter(j=>!orig.includes(j))){const x=[...orig];x[slot]=candidate;orders.push(x);}
 const proposals=orders.map(o=>({kind:'alternate-bring',teams:g.teams,steps:[steps[0].map((c,i)=>i===foe?'team '+o.join(''):c),...steps.slice(1)]}));
 for(const idx of orig){
   for(const item of ['Choice Scarf','Choice Specs','Sitrus Berry','Focus Sash','Clear Amulet','Covert Cloak','Assault Vest','Life Orb']){
    const t=structuredClone(g.teams);if(id(t[foe][idx-1].item)===id(item))continue;
    if(t[foe].some((m,k)=>k!==idx-1&&id(m.item)===id(item)))continue;
    t[foe][idx-1].item=item;proposals.push({kind:'hidden-item',teams:t,steps});
   }
   const t=structuredClone(g.teams),m=t[foe][idx-1],ev={...m.evs};let donor=['atk','spa','def','spd','hp'].find(k=>ev[k]>=8);
   if(donor&& (ev.spe||0)<=24){ev[donor]-=8;ev.spe=(ev.spe||0)+8;m.evs=ev;proposals.push({kind:'hidden-speed',teams:t,steps});}
 }
 // Frozen prior by group/seat, no teacher scores available when ordering alternatives.
 const kinds=['alternate-bring','hidden-item','hidden-speed'],wanted=kinds[(g.id+seat)%kinds.length];
 proposals.sort((a,b)=>Number(b.kind===wanted)-Number(a.kind===wanted));
 let tried=0;
 for(const p of proposals){
  if(++tried>36)break;
  if(p.kind!=='alternate-bring'&&!owner.team(p.teams[foe]).valid)continue;
  const v=replay(p.teams,g.seed,p.steps);if(!v)continue;
  let keep=false;try{const d=context(v,seat,g.teams[seat]);if(d.digest!==baseDigest||!oracle.snapshot(v))continue;keep=true;return {kind:p.kind,teams:p.teams,steps:p.steps,b:v,tried,matched:d.digest};}finally{if(!keep)v.destroy();}
 }
 return {kind:null,tried};
}
function rate(a){if(!a.length)return null;return a.reduce((s,x)=>s+x,0)/a.length;}
function score(a){if(!a.length)return null;const even=a.filter((_,i)=>i%2===0),odd=a.filter((_,i)=>i%2===1);return .65*rate(a)+.35*Math.min(rate(even)??rate(a),rate(odd)??rate(a));}
function summarize(rows,anchor){
 const common=rows[0].candidates.filter(a=>rows.every(r=>r.candidates.includes(a)));
 const evaluated=[];for(const action of common){
  const worlds=rows.map(r=>{const vals=r.grid[r.candidates.indexOf(action)]||[],base=r.grid[r.candidates.indexOf(anchor)]||[];
   if(base.length!==vals.length)throw Error('pairing mismatch');const d=vals.map((x,j)=>x-base[j]),q=score(vals),a=score(base);
   return {samples:vals.length,mean:rate(vals),robust:q,anchor_robust:a,delta:q===null?null:q-a,paired_net:d.reduce((v,x)=>v+x,0),paired_won:d.filter(x=>x>0).length,paired_lost:d.filter(x=>x<0).length,paired_tie:d.filter(x=>x===0).length};
  });
  evaluated.push({action,worlds,eligible:worlds.every(w=>w.samples>=cfg.minimumBlocks),target:worlds.every(w=>w.samples>=cfg.minimumBlocks)?Math.min(...worlds.map(w=>w.robust)):null});
 }
 const usable=evaluated.filter(a=>a.eligible),best=usable.filter(a=>a.action!==anchor&&a.worlds.every(w=>w.delta>=cfg.minDelta&&w.paired_net>=cfg.minNetWins)).sort((x,y)=>Math.min(...y.worlds.map(w=>w.delta))-Math.min(...x.worlds.map(w=>w.delta))||x.action.localeCompare(y.action))[0];
 const good=usable.filter(a=>a.action!==anchor);
 return {labels:evaluated,preferred:best?.action??null,anchor_observed:usable.some(x=>x.action===anchor),abstain_reason:best?null:!good.length?'no common sufficiently sampled alternative':good.some(x=>x.worlds.some(w=>w.delta>0)&&x.worlds.some(w=>w.delta<=0))?'hidden-world disagreement or tie':'no consistently positive paired evidence',unknown_count:null};
}
function collect(g,p,cell,dir){
 const key=g.id+'-'+cell.seat+'-'+cell.rev,prefix=p.steps.slice(0,cell.rev),base=replay(g.teams,g.seed,prefix);
 if(!base)throw Error('missing base replay');let other=null;
 try{
  const {ctx,legal,digest}=context(base,cell.seat,g.teams[cell.seat]);
  if(digest!==cell.context_sha||!legal.includes(cell.actor))throw Error('base context mismatch');
  const a=alternate(g,prefix,cell.seat,digest);other=a.b||null;
  const row={schema:cfg.schema,id:key,roster_group:g.id,split:g.split,rev:cell.rev,turn:cell.turn,context:ctx,context_sha256:digest,legal,incumbent:cell.actor,labels:[],preferred:null,abstain_reason:'no verified hidden alternate',paired_world_kind:a.kind};
  const evidence={id:key,group:g.id,seed:g.seed,episode_prefix:prefix,alt_kind:a.kind,alternate_attempts:a.tried};
  if(other){
   evidence.alternate={teams:a.teams,steps:a.steps,matched:a.matched};
   // Search streams depend on group/revision, not actual episode seed or any
   // future executed action. Same independent query salt in both hidden worlds.
   const seed=(g.query_seed+cell.rev*277+cell.seat*113)>>>0; evidence.search_seed=seed;
   evidence.teacher=[base,other].map(b=>oracle.decide(b,cell.seat,legal,{actorChoice:cell.actor,seed,mode:'robust',deadline:performance.now()+cfg.deadlineMs,maxTransitions:cfg.maxTransitions,maxNativeCalls:cfg.maxNativeCalls}));
   Object.assign(row,summarize(evidence.teacher,cell.actor));row.unknown_count=legal.length-row.labels.filter(x=>x.eligible).length;
  }
  fs.writeFileSync(path.join(dir,'public-'+key+'.json'),JSON.stringify(row),{flag:'wx'});
  fs.writeFileSync(path.join(dir,'oracle-'+key+'.json'),JSON.stringify(evidence),{flag:'wx'});
  return {key,split:g.split,alt:a.kind,think:row.preferred,abstain:row.abstain_reason,common:row.labels.length,eligible:row.labels.filter(x=>x.eligible).length,blocks:evidence.teacher?.map(x=>x.completed_blocks)};
 }finally{base.destroy();other?.destroy();}
}
async function main(){const [mode,...argv]=process.argv.slice(2);
 if(owner.runtime.revision!==cfg.simulator||crypto.createHash('sha256').update(fs.readFileSync(require.resolve('../../tools/oracle_teacher_v2.cjs'))).digest('hex')!==cfg.teacher_sha)throw Error('runtime/teacher pin');
 if(mode==='manifest'){fs.writeFileSync(argv[0],JSON.stringify(manifest(),null,2)+'\n',{flag:'wx'});return;}
 const [mf,dir,index,count,limit]=argv,plan=JSON.parse(fs.readFileSync(mf));if(JSON.stringify(plan.cfg)!==JSON.stringify(cfg))throw Error('manifest schema mismatch');
 for(const g of plan.groups){if(g.id%Number(count)!==Number(index)||limit&&g.id>=Number(limit))continue;
  const f=path.join(dir,'prefix-'+g.id+'.json');
  if(mode==='prefix')console.log(JSON.stringify(await build(g,dir)));
  else if(mode==='label'){
   const p=JSON.parse(fs.readFileSync(f));if(!p.prefix_ok){console.log(JSON.stringify({id:g.id,error:p.error}));continue;}for(const cell of p.selected)console.log(JSON.stringify(collect(g,p,cell,dir)));
  }else throw Error('Expected manifest|prefix|label');
 }
}
module.exports={manifest,create,context,alternate,summarize,cfg,collect,replay,build};
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
