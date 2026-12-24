'use strict';
// Research-only, given one public reconstruction. Only a completed simulator
// battle scores. One exploratory lane selects a candidate; fresh paired lanes
// must support it before the actor can be overridden. No move-specific rewards.
const {performance}=require('node:perf_hooks');
const {createPosition}=require('./practice_native_position.cjs');
const {owner,sim,rankPairs}=require('./strategy_eval.cjs');
const {actions,key,menuMap,privateWorldBoard}=require('./recovery_actions.cjs');
const {nativeLegal}=require('./practice_progress_policy.cjs');
const {ruleCmd}=require('./offline_arena.cjs');
const unique=a=>[...new Set(a.filter(Boolean))];
function eligible(req){
 const s=req?.scenarios?.[0];if(req?.verification_unsupported||!s?.known_four?.own||!s.known_four.opponent)return false;
 const n=['own','opponent'].map(k=>(s[k]?.length||0)+(s.bench?.[k]?.length||0));
 return s.own.length>0&&s.opponent.length>0&&n.every(v=>v<=3)&&n[0]+n[1]<=5;
}
function prefs(b,i,kind,legal){
 const acceptable=new Set(legal);
 return rankPairs(b,b.sides[i],kind).map(r=>r.choice).filter(c=>acceptable.has(c));
}
function nominate(b,anchor){
 const legal=nativeLegal(b,0);
 if(legal.length<=5)return unique([anchor,...legal]); // all direct legal roots on small menus, even low-ranked moves
 const a=prefs(b,0,'aggressive',legal),h=prefs(b,0,'heuristic',legal),d=prefs(b,0,'defensive',legal);
 return unique([anchor,a[0],h[0],d.find(c=>/(^|, )switch /.test(c)),d[0]]).slice(0,4);
}
function command(b,i,kind){
 const s=b.sides[i];if(!s.requestState)return null;
 const menu=nativeLegal(b,i);if(!menu.length)throw Error('Missing private native menu');
 return menu.length===1?menu[0]:(s.requestState==='move'?prefs(b,i,kind,menu)[0]:null)||ruleCmd(b,i,menu,privateWorldBoard(b));
}
const discovery={seed:[911,551,711,971],own:'aggressive',opponent:'aggressive'};
const confirmation=[
 {seed:[739,2457,3127,5525],own:'heuristic',opponent:'defensive'},
 {seed:[1729,3209,6011,7349],own:'heuristic',opponent:'aggressive'},
 {seed:[401,9211,107,1543],own:'aggressive',opponent:'heuristic'}
];
function outcome(root,row,lane,check){
 check();const b=owner.clone(root);
 try{
  b.prng=new sim.PRNG([...lane.seed]);
  for(let phase=0;!b.ended&&phase<18;phase++){
   check();
   // Select both commands before either side submits. Switch requests and
   // pivot/replacement phases are resolved natively, not treated as turns.
   const pending=b.sides.map(s=>!!s.requestState);
   const pair=[phase===0?row:command(b,0,lane.own),command(b,1,lane.opponent)];
   for(let i=0;i<2;i++)if(pending[i]&&!b.choose(b.sides[i].id,pair[i]))throw Error('Rejected native win-path action');
  }
  return !b.ended?null:b.winner===b.p1.name?1:b.winner===b.p2.name?0:.5;
 }finally{b.destroy();}
}
function race(rows,anchor,probe){
 const result={best:anchor,screened:0,confirmed:0,incomplete:0,baseline:[],alternative:[],exit:'no competing row'};
 if(rows.length<=1)return result;
 const score=(r,lane)=>{const w=probe(r,lane);if(w==null)result.incomplete++;return w;};
 const base=score(anchor,discovery);result.screened++;
 if(base==null||base===1){result.exit=base===1?'baseline wins discovery':'unfinished baseline';return result;}
 let challenger=null,top=base;
 for(const r of rows){if(r===anchor)continue;const u=score(r,discovery);result.screened++;
  if(u!=null&&u>top){challenger=r;top=u;if(top===1)break;}
 }
 if(!challenger){result.exit='no terminal gain in discovery';return result;}
 for(const l of confirmation){
  const old=score(anchor,l),next=score(challenger,l);result.confirmed++;
  result.baseline.push(old);result.alternative.push(next);
  if(old==null||next==null||old>next){result.exit='incomplete or adverse confirmation';return result;}
 }
 if(result.alternative.filter((v,i)=>v>result.baseline[i]).length>=2){result.best=challenger;result.exit='paired terminal gain';}
 else result.exit='insufficient confirmation';
 return result;
}
function runWithNominees(nominateRows,req,arm,emit=()=>{},opt={}){
 const cutoff=performance.now()+Math.max(0,Math.min(opt.remainingMsAtDispatch??3000,opt.softMs??2700)-70);
 if(arm!=='winpath-verify'||!eligible(req)||!req.incumbent?.length)return {complete:false,reason:'outside public endgame scope'};
 const max=opt.maxChoose??480;let n=0,b;
 const stop=Error('cutoff'),old=sim.Battle.prototype.choose;
 const check=()=>{if(performance.now()>=cutoff)throw stop;};
 const abstain=reason=>({complete:false,reason,nodes:n});
 sim.Battle.prototype.choose=function(...a){check();if(n>=max)throw stop;n++;opt.onNode?.();return old.apply(this,a);};
 try{
  check();b=createPosition(owner,req.scenarios[0],req.ledger);
  const pub=privateWorldBoard(b),anchor=menuMap(b.p1,owner.legal(b,0),pub).get(key(req.incumbent));
  if(!anchor)return abstain('unmapped anchor');
  const rows=nominateRows(b,anchor),r=race(rows,anchor,(row,lane)=>outcome(b,row,lane,check));
  const selected=actions(b.p1,r.best,pub);check();if(!selected)return abstain('unmapped output');
  const {best,...data}=r,update={stage:'winpath-grid',reason:r.exit,nodes:n,complete:true,
   actions:[{slate:[selected],compared_against:req.incumbent}],progress:{...data,rows:rows.length,changed:best!==anchor}};
  emit(update);return update;
 }catch(e){if(e===stop)return abstain('native or clock ceiling');throw e;}
 finally{b?.destroy();sim.Battle.prototype.choose=old;}
}
const runPolicy=(...args)=>runWithNominees(nominate,...args);
module.exports={eligible,runPolicy,runWithNominees,race,outcome,nominate,confirmation,discovery};
