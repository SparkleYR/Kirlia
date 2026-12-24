'use strict';
// Experimental verifier for local simulated battles only. The worker receives
// an actor anchor, own sheet and one public reconstruction, not a registration.
const {performance}=require('node:perf_hooks');
const {owner,sim,rankPairs}=require('./strategy_eval.cjs');
const {createPosition}=require('./practice_native_position.cjs');
const {actions,key,menuMap,privateWorldBoard}=require('./recovery_actions.cjs');
const {nativeLegal}=require('./practice_progress_policy.cjs');
const {singleProtectMenu,personal}=require('./practice_one_protect.cjs');
const {advance,follow}=require('./practice_survival_policy.cjs');
const spreads=new Set(['allAdjacent','allAdjacentFoes']);
const uniq=xs=>[...new Set(xs.filter(Boolean))];
const live=m=>m&&m.hp>0&&!m.fainted&&!m.volatiles?.commanding;
// Don't use a blanket Ghost immunity: e.g. Scrappy can hit a Ghost. Only
// remove unequivocally bad candidates on this hypothetical board; the native
// paths, not this prefilter, resolve Protect, incoming switches and abilities.
function canFake(source,target){
 return live(source)&&live(target)&&source.activeMoveActions===0&&
  (!target.hasType('Ghost')||source.hasAbility(['scrappy','mindseye'])||target.volatiles.foresight);
}
function menu(b,i){
 const s=b.sides[i],pub=privateWorldBoard(b),legal=i?nativeLegal(b,i):singleProtectMenu(s.activeRequest,nativeLegal(b,i));
 const set=new Set(legal),order=uniq([...rankPairs(b,s,'heuristic').map(x=>x.choice).filter(x=>set.has(x)),...legal]);
 return order.map(c=>({c,t:(actions(s,c,pub)||[]).map(a=>{
  const u=s.active[a.slot],v=a.target_side==='foe'?s.foe.active.find(m=>live(m)&&m.species.id===a.target):null,m=b.dex.moves.get(a.move||'');
  return {id:a.move,target:a.target,pivot:a.kind==='switch',protect:personal.has(a.move),foe:v,
   hit:a.kind==='move'&&m.category!=='Status'&&a.target_side!=='ally'&&a.move!=='fakeout',
   spread:spreads.has(m.target),fake:a.move==='fakeout'&&canFake(u,v),
   encore:a.move==='encore'&&!!v&&!!v.lastMove&&v.hasMove(v.lastMove.id),
   wind:a.move==='tailwind'&&!s.sideConditions.tailwind,wide:a.move==='wideguard'};
 })}));
}
function pairs(rows,field,target=null){
 return rows.find(r=>r.t.some((x,j)=>x[field]&&(!target||x.target===target)&&r.t.some((p,k)=>k!==j&&p.hit)))?.c;
}
function portfolio(b,inc){
 const ours=menu(b,0),foe=menu(b,1),base=ours.find(r=>r.c===inc);
 if(!base)return null;
 const ids=b.p1.active.filter(live).map(x=>x.species.id),targets=b.p2.active.filter(live).map(x=>x.species.id);
 // Two distinct rival slots, including when both have a last move. Do not
 // substitute a command aimed at the partner for one aimed at an enemy.
 const encore=uniq(ids.map(t=>pairs(foe,'encore',t)));
 const fake=uniq(targets.map(t=>pairs(ours,'fake',t)));
 const hasWind=b.p2.active.some(m=>live(m)&&m.hasMove('tailwind'));
 const wide=base.t.some(x=>x.spread)?pairs(foe,'wide'):null;
 if(!encore.length&&!(hasWind&&fake.length)&&!wide)return null;
 const replies=uniq([foe[0]?.c,...encore,pairs(foe,'wind'),pairs(foe,'protect'),pairs(foe,'pivot'),wide]);
 const rows=uniq([inc,...fake,ours.find(x=>x.t.length===2&&x.t.every(t=>t.hit))?.c,...(encore.length?[pairs(ours,'pivot')]:[])]);
 return {rows,replies,encore,fake,wide};
}
function choose(r,root,cont){
 // Matched alternatives must beat the actor across aggregate and worst case
 // at root and continuation. A safe failed override is an actual result.
 const stats=a=>({avg:a.reduce((s,v)=>s+v,0)/a.length,low:Math.min(...a)});
 const scores=r.map(row=>stats(root(row)));
 const order=r.map((x,i)=>i).filter(i=>i&&scores[i].avg>scores[0].avg+.06&&scores[i].low>=scores[0].low-.02)
  .sort((i,j)=>scores[j].avg-scores[i].avg||i-j);
 if(!order.length)return r[0];
 const k=order[0],base=stats(cont(r[0])),alt=stats(cont(r[k]));
 return alt.avg>base.avg+.06&&alt.low>=base.low-.02?r[k]:r[0];
}
function runPolicy(req,arm,emit=()=>{},opt={}){
 const stop=Error('budget'),end=performance.now()+Math.max(0,Math.min(opt.remainingMsAtDispatch??0,opt.softMs??0)-95);
 let n=0,b;const miss=reason=>({complete:false,reason,nodes:n});
 if(arm!=='support-verify'||req.verification_unsupported||!req.incumbent?.length||!(req.ledger.turn>=1&&req.ledger.turn<=3))return miss('outside public support scope');
 const s=req.scenarios[0];if(s.own.length!==2||s.opponent.length!==2||!s.opponent.some(m=>m.moves.some(x=>['encore','tailwind','wideguard'].includes(x))))return miss('no modeled support');
 const orig=sim.Battle.prototype.choose;
 const ck=()=>{if(performance.now()>=end)throw stop;};
 sim.Battle.prototype.choose=function(...x){ck();if(n>=opt.maxChoose)throw stop;n++;opt.onNode?.();return orig.apply(this,x);};
 try{
  b=createPosition(owner,s,req.ledger);const pub=privateWorldBoard(b),anchor=menuMap(b.p1,owner.legal(b,0),pub).get(key(req.incumbent));if(!anchor)return miss('unmapped anchor');
  const p=portfolio(b,anchor);if(!p||p.rows.length<2)return miss('no supported matched comparison');
  const cells=new Map();
  for(const row of p.rows)cells.set(row,p.replies.map(col=>advance(b,row,col,0,s.known_four,ck)));
  const picked=choose(p.rows,r=>cells.get(r).map(z=>z.v),r=>cells.get(r).map(z=>follow(z,s.known_four,ck)));
  const selected=actions(b.p1,picked,pub);ck();if(!selected)return miss('unmapped result');
  const progress={tested:p.rows.length*p.replies.length,encore_targets:p.encore.length,fake_targets:p.fake.length,wide:!!p.wide,changed:picked!==anchor,criterion:'support-coverage'};
  const result={complete:true,stage:'support-grid',nodes:n,actions:[{slate:[selected],compared_against:req.incumbent}],progress};emit(result);return result;
 }catch(e){if(e===stop)return miss('support budget');throw e;}
 finally{b?.destroy();sim.Battle.prototype.choose=orig;}
}
module.exports={runPolicy,portfolio,choose,canFake,menu};
