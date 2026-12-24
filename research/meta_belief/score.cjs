'use strict';
const fs=require('node:fs'),z=require('node:zlib'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {runtime}=require('../../tools/offline_arena.cjs'),{compile,calibrate,forecast,visibleKey,decode}=require('./belief.cjs'),{split,six}=require('./split.cjs');
const protocol=require('./protocol.json'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const pb=fs.readFileSync('out/observed-sets.json'),db=fs.readFileSync('out/registration-teams.json'),prior=JSON.parse(pb),data=JSON.parse(db),owner=runtime(),dex=owner.sim.Dex.mod('champions');
const batch=JSON.parse(z.gunzipSync(fs.readFileSync(process.argv[2])));
if(batch.protocolSha!==sha(fs.readFileSync(require.resolve('./protocol.json')))||batch.priorSha!==sha(pb)||batch.dataSha!==sha(db)||data.priorSha256!==sha(pb)||owner.runtime.revision!==protocol.native)throw Error('wrong frozen experiment inputs');
function metric(d,known,key){
 const actual=known?key:'@unknown',entries=[...d.entries,{key:'@unknown',p:d.unknown}].sort((a,b)=>b.p-a.p||a.key.localeCompare(b.key));
 const p=entries.find(x=>x.key===actual)?.p??0;
 let csum=0,i=0;for(;i<entries.length&&csum<0.9;i++)csum+=entries[i].p;
 const bin=entries.slice(0,i).some(x=>x.key===actual);
 return {p,logloss:-Math.log(Math.max(1e-12,p)),brier:1+entries.reduce((a,x)=>a+x.p*x.p,0)-2*p,credible90:bin?1:0,unknown:d.unknown,actualUnknown:known?0:1,known:known?1:0,knownRecall:known&&d.entries.some(x=>x.key===key)?1:0,top3:d.entries.slice(0,3).some(x=>x.key===key)?1:0,top1:d.entries[0]?.key===key?1:0};
}
const mean=x=>x.reduce((a,v)=>a+v,0)/Math.max(1,x.length);
const q=(xs,p)=>xs.slice().sort((a,b)=>a-b)[Math.max(0,Math.ceil(xs.length*p)-1)]??null;
function summary(rs){
 const all=rs.flatMap(r=>r.members),g=Object.fromEntries(['p','logloss','brier','credible90','unknown','actualUnknown','known','knownRecall','top3','top1'].map(k=>[k,mean(all.map(x=>x[k]))]));
 return {...g,prefixes:rs.length,members:all.length,knownCount:all.reduce((a,v)=>a+v.known,0),falseRemoved:all.reduce((a,v)=>a+v.known-v.knownRecall,0),
  orderPointCoverage:mean(all.filter(v=>v.known&&v.hasPoints).map(v=>Number(v.pointHit))),
  comparablePoints:all.filter(v=>v.known&&v.hasPoints).length,pointN:mean(all.filter(v=>v.known&&v.hasPoints).map(v=>v.pointN)),
  wholeUnknown:mean(rs.map(r=>r.whole.unknown)),wholeLogloss:mean(rs.map(r=>r.whole.logloss)),orderPrefixes:rs.filter(r=>r.orders).length,
  latencyMs:{median:q(rs.map(r=>r.ms),.5),p95:q(rs.map(r=>r.ms),.95)},sixMatch:rs.filter(r=>r.sixMatch>0).length,
  bins:[0,.2,.4,.6,.8].map(lo=>{const a=all.filter(x=>x.unknown>=lo&&(lo===.8||x.unknown<lo+.2));return {lo,n:a.length,predicted:mean(a.map(x=>x.unknown)),observed:mean(a.map(x=>x.actualUnknown))};})};
}
const output={protocolSha:batch.protocolSha,beliefSha:sha(fs.readFileSync(require.resolve('./belief.cjs'))),campaigns:{},games:batch.games.length,prefixes:batch.games.flatMap(x=>x.observed).length};
for(const strict of [false,true]){
 const sp=split(prior,data,strict),model=compile(dex,prior,sp.train),cal=calibrate(model,sp.cal,dex,prior);
 const groups=new Map(),cases=[];
 for(const g of batch.games)for(const obs of g.observed){
  for(const mode of protocol.modes){
   const t=performance.now(),d=forecast({dex,model,calibration:cal,...obs.before,mode}),ms=performance.now()-t;
   const members=[];
   for(const [family,x] of Object.entries(g.truth.members)){
    const known=model.byFamily.get(family)?.has(x.key)??false,m=d.member[family]??{unknown:1,entries:[],points:{}};
    const pts=m.points[x.key];
    members.push({...metric(m,known,x.key),family,key:x.key,hasPoints:Array.isArray(pts),pointHit:pts?.includes(x.points)??false,pointN:pts?.length??0});
   }
   const wholeKnown=[...model.bySix.values()].some(group=>group.some(r=>r.key===g.truth.registration));
   const sixths=sp.train.filter(r=>r.sets.filter(ref=>Object.values(g.truth.members).some(x=>x.key===ref.family+'/'+ref.index)).length>=5).length;
   const item={event:g.event,playerKey:g.playerKey,seat:g.seat,seed:g.seed,order:g.order,turn:obs.turn,mode,sixMatch:d.wholeRegistrations.before,nearJointRows:sixths,bad:d.observed.bad,orders:d.observed.orders.length,ms,members,whole:metric(d.whole,wholeKnown,g.truth.registration)};
   cases.push(item);const k=mode;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(item);
  }
 }
 const cmp=(r,mode)=>cases.find(a=>a.mode===mode&&['event','playerKey','seat','seed','order','turn'].every(k=>a[k]===r[k]));
 const order=groups.get('order'),falseOrder=order.flatMap(r=>r.members.filter((m,i)=>cmp(r,'team').members[i].knownRecall&&!m.knownRecall));
 const orderActualPointRemoved=order.flatMap(r=>r.members.filter((m,i)=>cmp(r,'team').members[i].pointHit&&!m.pointHit));
 const perEvent=Object.fromEntries(sp.testEvents.map(e=>[e,Object.fromEntries([...groups].map(([k,v])=>[k,summary(v.filter(x=>x.event===e))]))]));
 const leaveOne=sp.testEvents.map(e=>({omitted:e,diff:mean(sp.testEvents.filter(x=>x!==e).map(x=>perEvent[x].order.logloss-perEvent[x].reveals.logloss))}));
 output.campaigns[strict?'strictSix':'jointCopyPurged']={testEvents:sp.testEvents,calEvents:sp.calEvents,counts:{train:sp.train.length,cal:sp.cal.length,test:sp.test.length,removedTrain:sp.removed.train,removedCal:sp.removed.cal},cal,summary:Object.fromEntries([...groups].map(([k,v])=>[k,summary(v)])),perEvent,matchedSix:Object.fromEntries([...groups].map(([k,v])=>[k,{matched:summary(v.filter(x=>x.sixMatch)),unmatched:summary(v.filter(x=>!x.sixMatch))}])),leaveOne,falseOrder,orderActualPointRemoved,cases};
}
fs.writeFileSync(process.argv[3],JSON.stringify(output)+'\n');console.log('scored',output.games,output.prefixes);
