'use strict';
const fs=require('node:fs'),z=require('node:zlib'),assert=require('node:assert/strict'),G=require('./game-request.cjs'),P=require('./panel.json').groups.filter(x=>x.partition==='feasibility');
const D=['balanced','pressure'].map(style=>({kind:'script',style}));
function init(c){const own=P[c.i].variants[c.v],foe=P[1-c.i].variants[c.w],r=G.rankPlans(foe,own.map(x=>x.species)),a=r[0].order,brings=[a,G.flip(r.find(x=>G.four(x.order)===G.four(a)&&G.lead(x.order)!==G.lead(a)).order,1,0),G.flip(r.find(x=>G.four(x.order)!==G.four(a)&&![...G.lead(x.order)].some(y=>G.lead(a).includes(y))).order,0,1)],plans=G.candidates(G.rankPlans(own,P[1-c.i].species));assert.equal(new Set(brings.map(G.lead)).size,3);assert.equal(new Set(brings.map(G.four)).size,2);return {teams:[own,foe],order:brings[c.bring],plans};}
function verify(row){const p=init(row.c);for(const x of row.arms){if(x.failed)continue;G.verify(p.teams,row.c.seed,!!row.c.seat,x.result);assert(x.result.terminal!==null);}}
function main(){if(process.argv[2]==='--verify'){const p=JSON.parse(z.gunzipSync(fs.readFileSync(process.argv[3])));for(const r of p.rows)verify(r);console.log('verified',p.rows.length,'contexts and',p.rows.flatMap(r=>r.arms).filter(x=>!x.failed).length,'terminal command tapes');return;}
 const filename=process.argv[2],sh=Number(process.argv[3]||0),K=Number(process.argv[4]||1);if(!Number.isInteger(sh)||sh<0||sh>=K)throw Error('shard');let idx=-1;
 const rows=[];for(let i=0;i<2;i++)for(let v of [0,2])for(let w of [0,2])for(let bring=0;bring<3;bring++)for(let seed of [7643,50233])for(let seat of [0,1]){
 if(++idx%K!==sh)continue;const c={i,v,w,bring,seed,seat},p=init(c),arms=p.plans.map(order=>{try{return {order,result:G.run(p.teams,[order,p.order],D,seed,!!seat,{tape:true})};}catch(e){return {order,failed:e.stack};}});
 const row={c,opposingRawOrder:p.order,arms};verify(row);rows.push(row);}
 fs.writeFileSync(filename,z.gzipSync(JSON.stringify({sh,K,rows})),{flag:'wx'});console.log(sh,rows.length,rows.flatMap(x=>x.arms).length,rows.flatMap(x=>x.arms).filter(x=>x.failed).length,'failed');
}
if(require.main===module)main();module.exports={init,verify};
