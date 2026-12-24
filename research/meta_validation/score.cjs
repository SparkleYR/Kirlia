'use strict';
// Called offline on frozen native-game windows. No evaluator, secret team, future
// action or result is ever an argument to the engine. Withholding an analysis is counted.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const {performance}=require('node:perf_hooks'),{sha}=require('./generate.cjs'),lock=require(process.env.KIRLIA_HOLDOUT==='replica'?'./replica.json':'./seal.json');
const resolve=(v,d)=>v?path.resolve(v):path.join(__dirname,d);
const enginePath=resolve(process.env.KIRLIA_META_ENGINE,'../meta_engine/engine.cjs'),priorPath=resolve(process.env.KIRLIA_META_PRIOR,'../meta_only/observed-sets.json');
const {analyze}=require(enginePath),prior=JSON.parse(fs.readFileSync(priorPath));
function uniq(a){return [...new Set(a)];}
const inc=(bag,key,v=1)=>bag[key]=(bag[key]||0)+v;
function metrics(o,truth,seat){
 const count={},widths=[],damageWidths=[],moveBreadth=[],hitDetails=[],hyp=o.hypotheses||[],damage=o.damage||[],side=1-seat;
 for(const f of truth.forms){inc(count,'forms_n');if(hyp.some(h=>h.slot===f.slot&&h.form===f.form))inc(count,'forms_hit');}
 for(const m of truth.moves){inc(count,'moves_n');const xs=uniq(hyp.filter(h=>h.slot===m.slot).flatMap(h=>h.moves));moveBreadth.push(xs.length);if(xs.includes(m.move))inc(count,'moves_hit');}
 for(const v of truth.velocity){
  if(v.side!==side)continue;
  const matching=hyp.filter(h=>h.slot===v.slot&&h.form===v.form);
  const intervals=matching.filter(h=>h.speed).map(h=>[h.speed.min,h.speed.max]);inc(count,'speed_n');
  if(!intervals.length)continue;inc(count,'speed_published');
  if(intervals.some(([lo,hi])=>v.sp>=lo&&v.sp<=hi))inc(count,'speed_hit');
  const lo=Math.min(...intervals.map(p=>p[0])),hi=Math.max(...intervals.map(p=>p[1]));widths.push(hi-lo);
  for(const own of v.ownSpeeds){
   // Conditional effective-Speed comparison, NOT a claim about moves of different priority.
   inc(count,'order_pairs');if(lo<=own.sp&&hi>=own.sp)continue;inc(count,'order_resolved');
   if((lo>own.sp&&v.sp>own.sp)||(hi<own.sp&&v.sp<own.sp))inc(count,'order_right');
  }
 }
 for(const hit of truth.hits){
  if(!hit.beforeEarlierMove||hit.multi||hit.critical)continue;inc(count,'clean_hits');
  const matches=damage.filter(d=>d.actor===hit.actor&&d.target===hit.target&&d.move===hit.move&&d.side===(hit.side===seat?'own':'opponent')&&d.helpingHand===hit.help);
  hitDetails.push({roll:hit.pct,shown:matches.length>0,covered:matches.some(d=>hit.pct>=d.min&&hit.pct<=d.max),width:matches.length?Math.max(...matches.map(d=>d.max))-Math.min(...matches.map(d=>d.min)):null});if(!matches.length)continue;inc(count,'damage_shown');if(matches.some(d=>hit.pct>=d.min&&hit.pct<=d.max))inc(count,'damage_in_examples');
  damageWidths.push(Math.max(...matches.map(d=>d.max))-Math.min(...matches.map(d=>d.min)));
 }
 return {count,widths,damageWidths,moveBreadth,hitDetails,damageWorlds:o.coverage?.damageWorlds||0,damageCandidates:o.coverage?.damageCandidates||0};
}
function main(){
 const [inp,dest,startText='0',strideText='1']=process.argv.slice(2),g=JSON.parse(z.gunzipSync(fs.readFileSync(inp))),start=+startText,stride=+strideText;
 const priorSHA=sha(fs.readFileSync(priorPath));if(![lock.prior_sha256,require('./split-audit.json').purgedPriorSha256].includes(priorSHA))throw Error('model prior changed');if(!Number.isInteger(start)||start<0||start>=stride)throw Error('shard');
 const out=[];const digest=sha(fs.readFileSync(enginePath));
 for(const [j,game] of g.entries())if(j%stride===start)for(const q of game.cases){
  const t=performance.now();let o,error;try{o=analyze({...structuredClone(q.before),prior});}catch(e){error=String(e);o={};}
  const latency=performance.now()-t;out.push({c:game.c,turn:q.turn,latency,error:error||null,...metrics(o,q.truth,q.before.seat)});
 }
 if(sha(fs.readFileSync(enginePath))!==digest)throw Error('engine changed during run; freeze first');
 fs.writeFileSync(dest,JSON.stringify({digest,prior:priorSHA,games:g.length,rows:out})+'\n');console.log(out.length,'audited');
}
if(require.main===module)main();module.exports={metrics};
