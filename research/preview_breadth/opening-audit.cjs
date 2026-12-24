'use strict';
// Retrospective diagnostic only. No new choices or native policy calls.
// Reconstruct opening material utility from already frozen exact tapes.
const fs=require('node:fs'),z=require('node:zlib'),assert=require('node:assert/strict'),G=require('./game-request.cjs'),{init}=require('./envelope.cjs'),P=require('./envelope-summary.json'),publicReceipt=require('./request-feasibility.json');
function opening(g,p,result){const b=G.battle(p.teams,g.c.seed,!!g.c.seat);try{for(const ph of result.steps){if(b.ended||b.turn>=2&&b.requestState==='move')break;
 assert.deepEqual(b.sides.map(s=>s.requestState||''),ph.phase);for(let i=0;i<2;i++)if(ph.phase[i])for(const a of ph.attempts[i])assert.equal(b.choose(b.sides[i].id,a.cmd),a.ok);
 }const o=b.sides[g.c.seat],f=b.sides[1-g.c.seat],m=s=>s.pokemon.reduce((n,v)=>n+(v.fainted?0:v.hp/v.maxhp),0)/4,l=s=>s.pokemon.filter(v=>v.hp&&!v.fainted).length/4;return b.ended?(b.winner==='Focal'?1:b.winner==='Opponent'?-1:0):.7*(m(o)-m(f))+.3*(l(o)-l(f));}finally{b.destroy();}}
const rows=process.argv.slice(2).flatMap(f=>JSON.parse(z.gunzipSync(fs.readFileSync(f))).rows).map(g=>{const p=init(g.c);return {c:g.c,vals:Object.fromEntries(g.arms.map(a=>{assert(a.result);return [a.order,opening(g,p,a.result)];}))};});
const out=P.byRosterOwnVariant.map(g=>{
 const xx=rows.filter(r=>r.c.i===g.i&&r.c.v===g.v),anchor=g.plans[0],r=publicReceipt.rows.find(r=>r.i===g.i&&r.variant===g.v&&r.budget===18000).record,s=r.stats;
 const truth=g.plans.map(p=>{const d=xx.map(x=>x.vals[p]-x.vals[anchor]),mean=d.reduce((a,b)=>a+b,0)/d.length,worst=Math.min(...d);return {p,mean,worst,passes:mean>=.08&&worst>=-.35};});
 const robust=g.plans.filter(p=>Math.min(...g.byBringPairedDelta[p])>=0).sort((a,b)=>g.scores[b]-g.scores[a]||g.plans.indexOf(a)-g.plans.indexOf(b))[0];
 const actual=s.eliminated?.find(x=>x.p===robust),score=s.openingScores?.find(x=>x.p===robust),bestPublic=s.openingScores?.filter(x=>x.mean>=.08&&x.worst>=-.35).sort((a,b)=>b.mean-a.mean||a.p.localeCompare(b.p))[0];
 return {i:g.i,v:g.v,anchor,actualRobustBest:robust,actualRobustGain:g.scores[robust]-g.stock,actualTrueOpeningProxy:truth,publicOpeningElimination:actual||null,publicOpeningScore:score||null,publicSelectedForConfirmation:bestPublic?.p||null,publicFinal:r.order,publicReason:r.reason};
});
console.log(JSON.stringify(out,null,2));
