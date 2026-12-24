'use strict';
// Synthetic games only. The real opponent object is used to play/grade a fork and is never a worker input.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{performance}=require('node:perf_hooks');
const {owner,sim,ours,step,rankPairs}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{board,publicLines,ruleCmd}=require('../../tools/offline_arena.cjs');
const ctl=require('./controller.cjs'),synthetic=process.env.KIRLIA_REPLACEMENT_SYNTHETIC==='1',panel=require(synthetic?'./synthetic-panel.json':'./panel.json'),hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function menu(b,i){if(!b.sides[i].requestState)return [];const p=owner.clone(b);try{return arenaLegal(owner,p,i);}finally{p.destroy();}}
function pick(b,i,style='stock'){const l=menu(b,i),s=b.sides[i];if(!l.length)return null;if(l.length===1)return l[0];if(s.requestState==='move'&&style!=='stock'){const x=rankPairs(b,s,style).find(q=>l.includes(q.choice));if(x)return x.choice;}return ruleCmd(b,i,l,board(publicLines(b)));}
function native(c){const opp=panel.rosters[c.roster].team,teams=c.seat?[opp,ours]:[ours,opp];const b=new sim.Battle({formatid:owner.format().id,seed:[131,c.seed,293,c.seed*913%65536],send(){},p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])}});return b;}
function continuation(b,i,root,seed,style){
 const w=owner.clone(b);try{const opp=pick(w,1-i,style);w.prng=new sim.PRNG([1163,seed,2809,seed*13%65536]);step(w,i?[opp,root]:[root,opp]);let p=1;
 while(!w.ended&&p<100){step(w,[pick(w,0,i===0?'heuristic':style),pick(w,1,i===1?'heuristic':style)]);p++;}
 return w.ended?(w.winner===w.sides[i].name?1:w.winner===w.sides[1-i].name?0:.5):null;
 }finally{w.destroy();}}
async function play(c,session,revision){
 const b=native(c),i=c.seat,seen=new Set(),seenSupport=new Set(),records=[],steps=[],gateCounts={};let eligible=0,forced=0,revealedOpening=null;
 try{while(!b.ended&&steps.length<130){
  const me=b.sides[i],pair=b.sides.map((s,j)=>!s.requestState?null:s.requestState==='teampreview'?'team '+(j===i?['1645','3154'][c.ord]:panel.ordinalOrders[c.ord]):pick(b,j));
  if(synthetic&&revealedOpening===null&&b.sides[1-i].requestState==='move'){const l=menu(b,1-i),d=l.find(c=>/^switch \d+, switch \d+$/.test(c));if(d)pair[1-i]=d;revealedOpening=!!d;}
  if(me.requestState==='switch'){forced++;const legal=menu(b,i),type=me.activeRequest.forceSwitch.filter(Boolean).length;
   if(legal.length>=2){eligible++;let support=false;if(synthetic){const t=ctl.packet(b,i,ours,revision.n+1,legal,pair[i]);support=!t.reason;gateCounts[t.reason||'supported']=(gateCounts[t.reason||'supported']||0)+1;}
    if(!seen.has(type)||(synthetic&&support&&!seenSupport.has(type))){
    const firstOfType=!seen.has(type);seen.add(type);if(support)seenSupport.add(type);const receipt=hash(publicLines(b)),n=++revision.n;
    const start=performance.now(),lp=menu(b,i),base=ruleCmd(b,i,lp,board(publicLines(b))),stockMs=performance.now()-start;
    let emitted=null;const r=await session.choose(b,i,ours,n,{onFirst:e=>{if(emitted)throw Error('duplicate first incumbent');emitted=e;}});if(!emitted||emitted.revision!==n||emitted.choice!==base)throw Error('missing valid early switch');if(r.stock!==base||!legal.includes(r.choice)||hash(publicLines(b))!==receipt)throw Error('stock/mutation/legal evidence mismatch');
    const cells=legal.map(cmd=>({cmd,scores:[33619,44351,57179,62581].map((seed,k)=>continuation(b,i,cmd,seed,k%2?'defensive':'aggressive'))}));
    records.push({turn:b.turn,phaseIndex:steps.length,type,firstOfType,publicPrefixSha:receipt,stockMs,publicRecord:r,legal,cells});
   }}
  }
  step(b,pair);steps.push(pair);
 }
 if(!b.ended)throw Error('censored whole game');return {c,forced,eligible,revealedOpening,gateCounts,records,steps,terminal:{turn:b.turn,winner:b.winner,hash:hash(publicLines(b))}};
 }finally{b.destroy();}}
function verify(x){const b=native(x.c);try{for(const pair of x.steps)step(b,pair);if(!b.ended||hash(publicLines(b))!==x.terminal.hash||b.turn!==x.terminal.turn||b.winner!==x.terminal.winner)throw Error('independent native replay mismatch');}finally{b.destroy();}}
async function main(){const [out]=process.argv.slice(2),grid=panel.rosters.flatMap((_,roster)=>panel.seeds.flatMap((seed,ord)=>synthetic&&ord!==roster%2?[]:[0,1].map(seat=>({roster,seed,ord,seat})))),games=[],started=performance.now(),sess=await ctl.start(),warmMs=performance.now()-started;const rev={n:0};
 try{for(const c of grid){try{const g=await play(c,sess,rev);verify(g);games.push(g);}catch(e){games.push({c,failed:e.stack});}}}finally{await sess.close();}
 fs.writeFileSync(out,JSON.stringify({warmMs,planned:grid.length,games})+'\n',{flag:'wx'});console.log('complete',games.filter(g=>!g.failed).length,'failed',games.filter(g=>g.failed).length,'boards',games.flatMap(g=>g.records||[]).length);
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});module.exports={native,play,verify,menu,pick,continuation};
