'use strict';
const fs=require('node:fs'),z=require('node:zlib'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),G=require('./game.cjs'),C=require('./controller.cjs'),{DAG}=require('./dag.cjs'),P=require('./panel.json').groups.filter(x=>x.partition==='unscored-assessment');
const sha=b=>createHash('sha256').update(b).digest('hex');
const grid=P.flatMap((_,i)=>[1,2].flatMap(delta=>[0,2].map(v=>({i,j:(i+delta)%P.length,v}))));
async function plans(out,sh,K){assert.equal(P.length,4);const session=await C.start(),rows=[];let rev=0;
 try{for(const [index,c] of grid.entries()){if(index%K!==sh)continue;
 const own=P[c.i].variants[c.v],foeSpecies=P[c.j].species,stock=G.rankPlans(own,foeSpecies)[0].order,rec={};
 for(const budget of ((index%2)?[18000,3000]:[3000,18000])){let first=null;const r=await session.choose(own,foeSpecies,++rev,budget,{onFirst:e=>{assert(!first);first=e;}});assert.equal(r.anchor,stock);assert(first?.order===stock&&first.revision===rev);assert(G.rawOrders(G.rankPlans(own,foeSpecies)).includes(r.order));assert(r.nodes<=(budget===3000?480:2880));rec[budget]=r;}
 rows.push({index,c,stock,rec});console.log(JSON.stringify({index,c,stock,orders:[rec[3000].order,rec[18000].order],reasons:[rec[3000].reason,rec[18000].reason],native:[rec[3000].nodes,rec[18000].nodes],ms:[rec[3000].finalMs,rec[18000].finalMs]}));
 }}finally{await session.close();}
 fs.writeFileSync(out,JSON.stringify({sh,K,warm:session.warm,rows},null,2)+'\n',{flag:'wx'});
}
function loadPlanFiles(files){const rows=[],hashes=[];for(const f of files){const b=fs.readFileSync(f);hashes.push({file:f.split(/[\\/]/).at(-1),sha:sha(b)});rows.push(...JSON.parse(b).rows);}rows.sort((a,b)=>a.index-b.index);assert.equal(rows.length,16);assert.deepEqual(rows.map(x=>x.index),grid.map((_,i)=>i));rows.forEach(r=>assert.deepEqual(r.c,grid[r.index]));return {rows,hashes};}
function actual(r,h){const own=P[r.c.i].variants[r.c.v],foe=P[r.c.j].variants[h.w],rs=G.rankPlans(foe,P[r.c.i].species),a=rs[0].order,b=rs.find(x=>G.four(x.order)===G.four(a)&&G.lead(x.order)!==G.lead(a)),c=rs.find(x=>G.four(x.order)!==G.four(a)&&![...G.lead(x.order)].some(k=>G.lead(a).includes(k)));
 const orders=[a,G.flip(b.order,1,0),G.flip(c.order,0,1)];assert.equal(new Set(orders).size,3);assert.notEqual(G.four(orders[2]),G.four(a));const seed=([11261,46111][h.seed]+r.index*1213+h.w*6457+h.bring*773)%65536,policy=[{kind:'script',style:'balanced'},{kind:'script',style:h.seed?'reserve':'pressure'}];
 return {teams:[own,foe],oppOrder:orders[h.bring],seed,policy,swap:!!h.seat};
}
function verify(actualRow){const m=actual(actualRow.plan,actualRow.h);for(const x of actualRow.results)if(x.result){G.verify(m.teams,m.seed,m.swap,x.result);assert.notEqual(x.result.terminal,null);}}
function evaluate(out,sh,K,files){const p=loadPlanFiles(files),rows=[];for(const r of p.rows){if(r.index%K!==sh)continue;
 const choices={stock:r.stock,'3s':r.rec[3000].order,'18s':r.rec[18000].order};for(const w of [0,2])for(let bring=0;bring<3;bring++)for(let seed=0;seed<2;seed++)for(let seat=0;seat<2;seat++){
  const h={w,bring,seed,seat},m=actual(r,h),results=[...new Set(Object.values(choices))].map(order=>{try{const dag=new DAG(),x=G.run(m.teams,[order,m.oppOrder],m.policy,m.seed,m.swap,{tape:true,dag});return {order,result:x,dag:dag.metrics()};}catch(e){return {order,failed:e.stack};}}),x={plan:{index:r.index,c:r.c},h,opposingRawOrder:m.oppOrder,choices,results};verify(x);rows.push(x);}
 console.log('public root',r.index,'rows',rows.length);}
 fs.writeFileSync(out,z.gzipSync(JSON.stringify({sh,K,planHashes:p.hashes,rows})),{flag:'wx'});
}
async function main(){const [kind,out,s='0',k='1',...rest]=process.argv.slice(2);if(kind==='verify'){const m=JSON.parse(z.gunzipSync(fs.readFileSync(out)));for(const r of m.rows)verify(r);console.log('replayed',m.rows.length,'paired contexts',m.rows.flatMap(r=>r.results).filter(x=>x.result).length,'actual games');return;}
 const sh=+s,K=+k;assert(Number.isInteger(sh)&&sh>=0&&sh<K);if(kind==='plans')return plans(out,sh,K);if(kind==='actual')return evaluate(out,sh,K,rest);throw Error('kind plans|actual|verify');}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});module.exports={grid,actual,verify,loadPlanFiles};
