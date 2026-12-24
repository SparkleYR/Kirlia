'use strict';
// Offline private evaluator; cannot accept public match logs/network addresses. Only current synthetic snapshots.
// Primary root slate is supplied by publicSlate: never run a private own-action search to filter it.
const fs=require('fs'),path=require('path'),{performance}=require('perf_hooks');
const {owner,sim}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{command,stream,style}=require('../../src/python/kirlia/simulator/md_actions.cjs');
const O=require('../../tools/oracle_teacher_v2.cjs'),V=require('../teacher-transfer-v1/generate.cjs'),{cfg}=require('./manifest.cjs'),{publicSlate}=require('./slate.cjs'),dex=sim.Dex.mod('champions');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),mean=a=>a.length?a.reduce((v,x)=>v+x,0)/a.length:null;
const guard=/^(protect|detect|kingsshield|spikyshield|silktrap|burningbulwark|banefulbunker|wideguard|quickguard)$/,support=/^(?:(?:fakeout|firstimpression|helpinghand|followme|ragepowder|trickroom|tailwind|icywind|electroweb|haze|taunt|encore|swordsdance|calmmind|nastyplot|thunderwave|auroraveil|lightscreen|reflect))$/;
function signedFoe(b,i){return b.sides[1-i].pokemon.filter(p=>!p.fainted&&p.hp>0).map(p=>[p.species.id,p.ability,p.item,p.storedStats,p.hp,p.maxhp]).sort((x,y)=>x[0].localeCompare(y[0]));}
function alternating(g,prefix,seat,digest,b){
 const foe=1-seat,order=prefix[0][foe].slice(5).split('').map(Number),proposals=[];
 for(const j of [3,2])for(const k of [1,2,3,4,5,6].filter(q=>!order.includes(q))){const o=order.slice();o[j]=k;proposals.push({kind:'alternate-bring',teams:g.teams,steps:[prefix[0].map((c,i)=>i===foe?'team '+o.join(''):c),...prefix.slice(1)]});}
 for(const j of order){
  const orig=g.teams[foe][j-1];for(const item of ['Choice Scarf','Choice Specs','Sitrus Berry','Focus Sash','Clear Amulet','Covert Cloak','Assault Vest','Life Orb']){
   if(sim.toID(orig.item)===sim.toID(item)||g.teams[foe].some((m,k)=>k!==j-1&&sim.toID(m.item)===sim.toID(item)))continue;
   const t=structuredClone(g.teams);t[foe][j-1].item=item;proposals.push({kind:'hidden-item',teams:t,steps:prefix});}
  const t=structuredClone(g.teams),m=t[foe][j-1],ev={...m.evs},donor=['atk','spa','def','spd','hp'].find(k=>ev[k]>=8);
  if(donor&&(ev.spe||0)<=24){ev[donor]-=8;ev.spe=(ev.spe||0)+8;m.evs=ev;proposals.push({kind:'hidden-speed',teams:t,steps:prefix});}
 }
 const kinds=['alternate-bring','hidden-item','hidden-speed'],wanted=kinds[(g.id+seat)%3],orig=signedFoe(b,seat);proposals.sort((a,b)=>Number(b.kind===wanted)-Number(a.kind===wanted));
 let tried=0;
 for(const p of proposals){if(++tried>48)break;if(p.kind!=='alternate-bring'&&!owner.team(p.teams[foe]).valid)continue;
  const v=V.replay(p.teams,g.seed,p.steps);if(!v)continue;
  let keep=false;try{if(eq(orig,signedFoe(v,seat)))continue;const d=V.context(v,seat,g.teams[seat]);if(d.digest!==digest||!O.snapshot(v))continue;keep=true;return {...p,b:v,tried};}finally{if(!keep)v.destroy();}
 }
 return {kind:null,tried};
}
function rootReplies(b,i,salt){
 const j=1-i,legal=arenaLegal(owner,b,j);
 if(!legal.length)throw Error('No opposing simultaneous legal choices');
 const order=O.portfolio(b,j,legal,stream(salt),null);
 const s=b.sides[j],ids=c=>c.split(', ').map((p,k)=>p.startsWith('move ')?s.activeRequest.active[k].moves[Number(p.split(' ')[1])-1].id:p.startsWith('switch ')?'switch':'pass');
 const rows=order.map(c=>({c,ids:ids(c)})),used=new Set(),tags=['greedy','switch','guard','disruption'];
 const desired=[()=>true,x=>x.includes('switch')||x.some(m=>['uturn','voltswitch','partingshot','flipturn'].includes(m)),x=>x.some(m=>guard.test(m)),x=>x.some(m=>support.test(m)||dex.moves.get(m).priority>0&&!guard.test(m))];
 return tags.map((t,k)=>{const first=rows.find(y=>!used.has(y.c)&&desired[k](y.ids)),row=first||rows.find(y=>!used.has(y.c))||rows[0];used.add(row.c);return {nomination:t,command:row.c,realized:desired[k](row.ids),moves:row.ids};});
}
function run(bytes,i,action,reply,salt){
 const b=O.load(bytes,salt),rng=[stream(salt^0x272d10b),stream(salt^0x4183d27)],styles=rng.map(style);let calls=0,phases=0,repairs=0;
 try{for(;!b.ended&&phases<cfg.phase_cap;phases++){
   let cs=[null,null];if(!phases){cs[i]=action;cs[1-i]=reply;}else{
    const dynamics=b.prng;try{
     cs=b.sides.map((s,j)=>{if(!s.requestState)return null;b.prng=new sim.PRNG([473,phases+1,(salt>>>0)%65536,(3559+j*2581)%65536]);return command(b,s,rng[j],styles[j]);});
    }finally{b.prng=dynamics;}
   }for(let j=0;j<2;j++)if(cs[j]!==null){calls++;if(!b.choose(b.sides[j].id,cs[j])){
    if(!phases)throw Error('Illegal teacher root command '+cs[j]);repairs++;calls++;
    if(!b.choose(b.sides[j].id,'default'))throw Error('Invalid native continuation fallback');}}
  }
  return {value:b.ended?(b.winner?Number(b.winner===b.sides[i].name):.5):null,calls,phases,repairs};
 }finally{b.destroy();}
}
function robust(vals,blocks){
 if(!vals.length)return null;
 const strata=[0,1,2,3].map(j=>mean(vals.filter((_,k)=>blocks[k]%4===j)));if(strata.some(x=>x===null))return null;
 return .65*mean(strata)+.35*Math.min(...strata);
}
function reduce(results,commands,anchor){
 const K=cfg.blocks,blocks=[];for(let k=0;k<K;k++)if(results.every(z=>z.grid.every(row=>row[k]!==null)))blocks.push(k);
 const n=blocks.length,labels=commands.map((action,ai)=>{
  const worlds=results.map(z=>{const vals=blocks.map(k=>z.grid[ai][k]),anch=blocks.map(k=>z.grid[0][k]),d=vals.map((x,k)=>x-anch[k]),rob=robust(vals,blocks),as=robust(anch,blocks);
   return {samples:n,mean:mean(vals),robust:rob,anchor_robust:as,delta:rob!==null?rob-as:null,paired_net:d.reduce((s,x)=>s+x,0),paired_won:d.filter(x=>x>0).length,paired_lost:d.filter(x=>x<0).length,paired_tie:d.filter(x=>x===0).length,paired_outcomes:d,anchor_outcomes:anch,outcomes:vals};});
  const eligible=n>=8&&worlds.every(w=>w.robust!==null);return {action,worlds,eligible,target:eligible?Math.min(...worlds.map(w=>w.robust)):null};
 });
 const pos=labels.filter(a=>a.action!==anchor&&a.eligible&&a.worlds.every(w=>w.delta>=.125&&w.paired_net>=3)).sort((a,b)=>Math.min(...b.worlds.map(w=>w.delta))-Math.min(...a.worlds.map(w=>w.delta))||a.action.localeCompare(b.action));
 return {labels,preferred:pos[0]?.action||null,block_count:n,block_indices:blocks,abstain_reason:pos[0]?null:n<8?'insufficient paired terminal outcomes':'no consistent positive paired comparison'};
}
function collect(g,p,cell,dir){
 const t=performance.now(),id=g.id+'-'+cell.seat+'-'+cell.rev,i=cell.seat,prefix=p.steps.slice(0,cell.rev),b=V.replay(g.teams,g.seed,prefix);if(!b)throw Error('Base replay failed');
 let v=null;try{
  const {ctx,legal,digest}=V.context(b,i,g.teams[i]);if(digest!==cell.context_sha||!legal.includes(cell.actor)||!O.snapshot(b))throw Error('Invalid prefix');
  const row={schema:cfg.schema,id,roster_group:g.id,split:g.split,turn:cell.turn,rev:cell.rev,context:ctx,context_sha256:digest,legal,incumbent:cell.actor,labels:[],slate:[],slate_sources:[],preferred:null,abstain_reason:null,paired_world_kind:null,block_count:0};
  const e={id,group:g.id,episode_prefix:prefix,seed:g.seed,teacher:[],alternate:null,elapsed_ms:0};
  let sl=null;try{sl=publicSlate(dex,ctx,legal,cell.actor);}catch(err){if(!/^(Unsupported public|Ambiguous public|No verified target|Ambiguous semantic native alias|Unusable public move)/.test(err.message))throw err;row.abstain_reason=err.message;}
  if(sl){
   row.slate=sl.commands;row.slate_sources=sl.sources;const a=alternating(g,prefix,i,digest,b);v=a.b||null;e.alternate_attempts=a.tried;row.paired_world_kind=a.kind;
   if(!v)row.abstain_reason='no observationally equivalent distinct surviving world';
   else{
    const dv=V.context(v,i,g.teams[i]);if(!eq(dv.ctx,ctx)||!eq(dv.legal,legal)||!eq(publicSlate(dex,dv.ctx,dv.legal,cell.actor),sl))throw Error('Private information changed public slate');
    e.alternate={teams:a.teams,steps:a.steps,kind:a.kind};const query=(g.query_seed+i*3779+cell.rev*104729)>>>0;
    for(const w of [b,v]){
     const bytes=O.snapshot(w),probe=O.load(bytes,query^0x742aa);let replies;try{replies=rootReplies(probe,i,query^0x72b9c);}finally{probe.destroy();}
     const r={replies,grid:sl.commands.map(()=>[]),rollouts:0,terminal:0,calls:0,phases:0,repairs:0};
     for(let k=0;k<cfg.blocks;k++)for(const [j,c] of sl.commands.entries()){
      const y=run(bytes,i,c,replies[k%4].command,(query+79043*(k+1))>>>0);r.grid[j].push(y.value);r.rollouts++;r.terminal+=Number(y.value!==null);r.calls+=y.calls;r.phases+=y.phases;r.repairs+=y.repairs;
     }e.teacher.push(r);
    }
    Object.assign(row,reduce(e.teacher,sl.commands,cell.actor));
   }
  }
  e.elapsed_ms=performance.now()-t;row.unknown_count=legal.length-row.labels.filter(a=>a.eligible).length;
  fs.writeFileSync(path.join(dir,'oracle-'+id+'.json'),JSON.stringify(e),{flag:'wx'});fs.writeFileSync(path.join(dir,'public-'+id+'.json'),JSON.stringify(row),{flag:'wx'});
  return {id,secs:Math.round(e.elapsed_ms/100)/10,eligible:row.labels.filter(x=>x.eligible).length,alternate:row.paired_world_kind,blocks:row.block_count,abstain:row.abstain_reason};
 }finally{b.destroy();v?.destroy();}
}
module.exports={collect,replenish:alternating,rootReplies,run,reduce,signedFoe,robust};
if(require.main===module){const [file,dir,idx,n]=process.argv.slice(2);for(const g of JSON.parse(fs.readFileSync(file)).groups)if(g.id%Number(n)===Number(idx)){
 const p=JSON.parse(fs.readFileSync(path.join(dir,'prefix-'+g.id+'.json')));for(const c of p.selected)console.log(JSON.stringify(collect(g,p,c,dir)));
}}
