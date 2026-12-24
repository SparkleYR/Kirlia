'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const {owner,sim,ours,step,dex}=require('../../tools/strategy_eval.cjs'),{buildSample}=require('../../tools/recovery_projection.cjs'),{publicLines}=require('../../tools/offline_arena.cjs'),{pick}=require('../replacement_lab/trial.cjs'),W=require('../public_expectation/worlds.cjs');
const {fam,H,key}=require('./panel.cjs'),P=require('./panel.json'),catalog=require('../meta_only/observed-sets.json'),reg=require('../meta_only/registration-teams.json').teams;
const exact=new Set(reg.filter(r=>catalog.events[r.event].date<='2026-12-10').map(r=>key(r.sets.map(v=>v.family)))),samplerSha=crypto.createHash('sha256').update(fs.readFileSync(require.resolve('../public_expectation/worlds.cjs'))).digest('hex');assert.equal(samplerSha,'a5072dbf1b985fdc159054a0513f62b5a371df54074083c01f81bb55643054f2');
function order(row,method,seed){const shuffled=row.team.map((v,i)=>[H([seed,method,v.species,'unseen-realms']),i]).sort((a,b)=>a[0].localeCompare(b[0])).map(x=>x[1]);
 if(method==='random')return shuffled;
 if(method==='core')return [...shuffled.filter(i=>row.core.includes(fam(row.team[i].species))),...shuffled.filter(i=>!row.core.includes(fam(row.team[i].species)))];
 function val(i){const s=dex.species.get(row.team[i].species);return ours.reduce((a,m)=>{const f=dex.species.get(m.species);const att=(a,b)=>Math.max(...a.types.map(t=>dex.getImmunity(t,b)?Math.max(-2,Math.min(2,dex.getEffectiveness(t,b))):-3));return a+att(s,f)-att(f,s);},0);}
 return shuffled.sort((a,b)=>val(b)-val(a));
}
// Single allowed interface. The caller does not pass the native foe, the bring method, or the simulator PRNG.
function predict({ownSide,lines,seat,ownTeam,revision}){
 const start=performance.now(),out={seen:null,reason:null,exemplar:null,completed:null,completeSizes:null},q=buildSample({b:{dex,sides:seat?[null,ownSide]:[ownSide,null]},i:seat,ownTeam,revision,lines});
 if(!q.sample||q.unsupported){out.reason=q.unsupported||'no public projection';out.ms=performance.now()-start;return out;}
 const sample=q.sample,preview=sample.opponent_preview.map(fam),seen=Object.keys(sample.ledger.pokemon.opponent).map(fam);out.exactSixRegistration=exact.has(key(preview));
 if(preview.length!==6||new Set(preview).size!==6||new Set(seen).size!==seen.length||seen.length>4||seen.some(f=>!preview.includes(f))){out.reason='public families inconsistent';out.ms=performance.now()-start;return out;}
 out.seen=seen;const notShown=sample.opponent_preview.filter(n=>!seen.includes(fam(n))),possible=W.combo(notShown,4-seen.length);out.full=possible.map(xs=>key(xs.map(fam)));const ctx={seat,public_prefix:lines,own_registration:ownTeam};
 const seed=[seat,lines,ownTeam.map(r=>dex.toID(r.species))],u=parseInt(H([seed,'bench']).slice(0,8),16)/4294967296,a=Math.floor(u*possible.length),b=(a+Math.max(1,Math.floor(possible.length/2)))%possible.length;out.exemplar=[out.full[a],out.full[b]];
 const r=W.create({dex,ctx,sample});if(r.reason){out.reason=r.reason;}else{out.completed=r.sources.map(o=>key(o.syntheticReserve.map(fam)));out.completeSizes=r.scenarios.map(s=>[s.opponent.length,s.bench.opponent.length]);assert.deepEqual(r.sources.map(o=>key(o.syntheticReserve.map(fam))),out.exemplar);}
 out.ms=performance.now()-start;return out;
}
function create(c){const R=P.rows[c.roster],oppOrder=order(R,c.method,c.seed).slice(0,4),o=oppOrder.map(i=>i+1).join(''),ii=[ours,R.team];const b=new sim.Battle({formatid:owner.format().id,seed:[101,c.seed,17,(c.seed*713)%65536],send(){},p1:{name:'A',team:structuredClone(ii[c.seat])},p2:{name:'B',team:structuredClone(ii[1-c.seat])}});return {b,foe:'team '+o,actual:oppOrder.map(i=>fam(R.team[i].species))};}
function game(c){
 const {b,foe,actual}=create(c),i=c.seat,steps=[],rows=[],tried=new Set();let forced=0;
 try{while(!b.ended&&steps.length<130){const side=b.sides[i],lines=publicLines(b);if(side.activeRequest?.forceSwitch?.some(Boolean)){forced++;
 // Key is entirely public; derived from switch/drag events, not grade data. Forecast any ambiguous transforms separately.
 const p='p'+(2-i),seenHint=new Set(lines.map(s=>s.split('|')).filter(x=>['switch','drag','replace'].includes(x[1])&&x[2]?.startsWith(p)).map(x=>fam(x[3].split(',')[0]))).size,slots=side.activeRequest.forceSwitch.filter(Boolean).length,k=slots+'-'+seenHint;
 if(!tried.has(k)){tried.add(k);const r=predict({ownSide:side,lines,seat:i,ownTeam:ours,revision:steps.length}),truth=r.seen&&key(actual.filter(f=>!r.seen.includes(f)));rows.push({at:steps.length,slots,publicSeenHint:seenHint,lp:H(lines),forecast:r,truth});}}
 const cmds=b.sides.map((s,j)=>s.requestState==='teampreview'?(j===i?'team 1645':foe):pick(b,j));step(b,cmds);steps.push(cmds);}
 if(!b.ended)throw Error('incomplete native trajectory');return {c,forced,rows,steps,turn:b.turn,final:H(publicLines(b))};
 }finally{b.destroy();}}
function verify(g,score=false){const {b,actual}=create(g.c),rows=new Map(g.rows.map(r=>[r.at,r])),i=g.c.seat;try{for(let t=0;t<g.steps.length;t++){const r=rows.get(t);if(r){const lines=publicLines(b);assert.equal(H(lines),r.lp);if(score){const f=predict({ownSide:b.sides[i],lines,seat:i,ownTeam:ours,revision:t}),frozen={...r.forecast};delete f.ms;delete frozen.ms;assert.deepEqual(f,frozen);if(f.seen)assert.equal(key(actual.filter(v=>!f.seen.includes(v))),r.truth);}}step(b,g.steps[t]);}assert(b.ended);assert.equal(H(publicLines(b)),g.final);}finally{b.destroy();}}
function main(){if(process.argv[2]==='--verify'){const p=JSON.parse(z.gunzipSync(fs.readFileSync(process.argv[3])));for(const g of p.games){if(g.failed)continue;verify(g,true);}console.log('recomputed whole native streams and forecast outputs',p.games.length);return;}
 const games=[];for(let roster=0;roster<P.rows.length;roster++){for(let j=0;j<P.seeds.length;j++)for(let seat=0;seat<2;seat++){const c={roster,method:P.bringMethods[j],seed:P.seeds[j],seat};try{const g=game(c);verify(g);games.push(g);}catch(e){games.push({c,failed:e.stack});}}}
 fs.writeFileSync(process.argv[2],z.gzipSync(JSON.stringify({samplerSha,games})),{flag:'wx'});console.log('verified',games.filter(g=>!g.failed).length,'/',games.length,'forks',games.flatMap(g=>g.rows||[]).length);
}
if(require.main===module)main();module.exports={predict,create,order,game,verify};
