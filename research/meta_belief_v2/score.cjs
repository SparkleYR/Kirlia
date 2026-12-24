'use strict';
const fs=require('node:fs'),z=require('node:zlib'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {runtime}=require('../../tools/offline_arena.cjs'),base=require('../meta_belief/belief.cjs'),v2=require('./model.cjs'),{options,points}=require('./order.cjs'),{split}=require('./split.cjs'),protocol=require('./protocol.json');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),pb=fs.readFileSync('out/observed-sets.json'),db=fs.readFileSync('out/registration-teams.json'),prior=JSON.parse(pb),data=JSON.parse(db),owner=runtime(),dex=owner.sim.Dex.mod('champions');
const batch=JSON.parse(z.gunzipSync(fs.readFileSync(process.argv[2])));
if(batch.protocolSha!==sha(fs.readFileSync(require.resolve('./protocol.json')))||batch.priorSha!==sha(pb)||batch.dataSha!==sha(db)||data.priorSha256!==sha(pb)||owner.runtime.revision!==protocol.native)throw Error('wrong inputs');
const mean=xs=>xs.length?xs.reduce((a,x)=>a+x,0)/xs.length:null,quant=(xs,p)=>xs.length?xs.slice().sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]:null;
const metrics=(d,known,key)=>{
 const truth=known?key:'@unknown',entries=[...d.entries,{key:'@unknown',p:d.unknown}].sort((a,b)=>b.p-a.p||a.key.localeCompare(b.key));
 const p=entries.find(x=>x.key===truth)?.p??0;
 let sum=0,j=0;for(;j<entries.length&&sum<.9;j++)sum+=entries[j].p;
 return {nll:-Math.log(Math.max(1e-12,p)),brier:1+entries.reduce((a,x)=>a+x.p*x.p,0)-2*p,credible90:Number(entries.slice(0,j).some(x=>x.key===truth)),unknown:d.unknown,trueUnknown:Number(!known),trueKnown:Number(known),retained:Number(known&&d.entries.some(x=>x.key===key)),top3:Number(d.entries.slice(0,3).some(x=>x.key===key))};
};
function queueAudit(g,o){
 const t=g.oracle.find(t=>t.turn===o.turn&&t.actor.slot===o.slots[0]&&t.actor.move===o.actorMoves[0]&&t.pending.some(x=>x.slot===o.slots[1]&&x.move===o.actorMoves[1]));
 if(!t)return {notPending:1};
 const y=t.pending.find(x=>x.slot===o.slots[1]&&x.move===o.actorMoves[1]),f=t.actor.slot.startsWith('p'+(2-g.seat))?t.actor:y,own=f===y?t.actor:y,truth=g.truth.members[o.family];
 if(!truth)return {missingIdentity:1};
 const q=options(dex,o.context,truth.registration,truth.points);
 if(!q)return {unsupportedTrue:1};
 const exact=q.some(x=>x.speed===f.speed&&x.priority===f.priority)&&o.ownOptions.some(x=>x.speed===own.speed&&x.priority===own.priority);
 const proof=points(dex,{...truth.registration,family:o.family},[o],[truth.points]);
 return {nativeCompared:1,nativeMismatch:Number(!exact),sameActualPriority:Number(f.priority===own.priority),certifiedTrue:Number(proof.certified>0),falseTruePoint:Number(!proof.points.includes(truth.points)),...(!exact||!proof.points.includes(truth.points)?{witness:{o,f,own,q,truth,proof}}:{})};
}
function summarize(rows){
 const ms=rows.flatMap(r=>r.members),known=ms.filter(x=>x.trueKnown),pts=known.filter(x=>x.pointCount!==undefined),fields={};
 for(const k of ['nll','brier','credible90','unknown','trueUnknown','top3'])fields[k]=mean(ms.map(x=>x[k]));
 return {prefixes:rows.length,memberLabels:ms.length,...fields,known:known.length,falseRemoved:known.filter(x=>!x.retained).length,knownSpCompared:pts.length,knownSpFalse:pts.filter(x=>!x.truePointKept).length,pointCount:mean(pts.map(x=>x.pointCount)),withOrders:rows.filter(x=>x.orders>0).length,withCertified:rows.filter(x=>x.certified>0).length,withNarrowing:rows.filter(x=>x.narrowed>0||x.removed>0).length,orders:rows.reduce((a,r)=>a+r.orders,0),ms:{median:quant(rows.map(x=>x.ms),.5),p95:quant(rows.map(x=>x.ms),.95)}};
}
const out={games:batch.games.length,prefixes:batch.games.flatMap(g=>g.observed).length,inputSha:{prior:sha(pb),registrations:sha(db),protocol:batch.protocolSha,orderModel:sha(fs.readFileSync(require.resolve('./order.cjs'))),batch:sha(fs.readFileSync(process.argv[2]))},campaigns:{}};
for(const strict of [false,true]){
 const s=split(prior,data,strict),model=base.compile(dex,prior,s.train),calibration=base.calibrate(model,s.cal,dex,prior);
 const cases=[],oracle={},witnesses=[];
 for(const g of batch.games)for(const q of g.observed){
  for(const mode of ['reveals','team','order','order2']){
   const args={dex,model,calibration,...q.before,mode},start=performance.now(),f=mode==='order2'?v2.forecast(args):base.forecast(args),ms=performance.now()-start;
   const members=Object.entries(g.truth.members).map(([family,t])=>{
    const d=f.member[family]??{entries:[],unknown:1,points:{}},known=model.byFamily.get(family)?.has(t.key)??false,pts=d.points[t.key];
    return {...metrics(d,known,t.key),family,key:t.key,...(pts?{pointCount:pts.length,truePointKept:pts.includes(t.points)}:{})};
   });
   const r={mode,event:g.event,account:g.playerKey,seat:g.seat,seed:g.seed,order:g.order,turn:q.turn,members,ms,orders:f.observed.orders.length,certified:f.orderDiagnostics?.certified??0,removed:f.orderDiagnostics?.removed??0,narrowed:f.orderDiagnostics?.narrowed??0};
   cases.push(r);
   if(mode==='order2')for(const o of f.observed.orders){
    const a=queueAudit(g,o);for(const [k,v] of Object.entries(a)){if(k==='witness')witnesses.push({event:g.event,account:g.playerKey,seat:g.seat,seed:g.seed,...v});else oracle[k]=(oracle[k]||0)+v;}
   }
  }
 }
 const modes=['reveals','team','order','order2'],summary=Object.fromEntries(modes.map(m=>[m,summarize(cases.filter(c=>c.mode===m))]));
 const perEvent=Object.fromEntries(s.testEvents.map(e=>[e,Object.fromEntries(modes.map(m=>[m,summarize(cases.filter(c=>c.mode===m&&c.event===e))]))]));
 out.campaigns[strict?'strict':'jointCopyPurged']={train:s.train.length,cal:s.cal.length,test:s.test.length,removed:s.removed,oldPanelOverlap:s.oldPanelOverlap,calibration,summary,perEvent,oracle,witnesses,leaveOne:s.testEvents.map(e=>({omitted:e,deltaNll:mean(s.testEvents.filter(x=>x!==e).map(x=>perEvent[x].order2.nll-perEvent[x].order.nll))}))};
}
fs.writeFileSync(process.argv[3],JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out.campaigns.jointCopyPurged.summary));console.log(JSON.stringify(out.campaigns.jointCopyPurged.oracle));
