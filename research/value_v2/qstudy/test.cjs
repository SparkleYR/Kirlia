'use strict';
const A=require('node:assert/strict'),test=require('node:test');
const G=require('./generate.cjs'),B=require('../generate.cjs'),P=require('../expansion/generate.cjs'),Q=require('./qscore.cjs');
const old=[...B.panel(G.owner),...P.panel(G.owner)],panel=G.panel();
test('new generated four combinations globally disjoint from both previous studies',()=>{
 const past=new Set(old.flatMap(r=>r.teams.flatMap(B.fours)));
 A.equal(panel.length,80);
 for(const g of panel)for(const t of g.teams)for(const k of B.fours(t)){A.ok(!past.has(k));past.add(k);}
 const seen=new Set();
 for(const g of panel)for(let i=0;i<2;i++)for(let k=0;k<4;k++){
  const q=G.rng('q-completion',g.group,i,k).join(','),p=G.rng('q-planning',g.group,i,k).join(',');
  A.ok(!seen.has(q)&&!seen.has(p)&&q!==p);seen.add(q);seen.add(p);
 }
});
test('action-conditioned features differ across actions but never depend on the future outcome sample',()=>{
 const d=G.discover(panel[0],0);A.ok(d.root);
 try{
  const x=G.context(d.root,0,0,d.e),features=x.grid.map(r=>r.map(c=>c.x));
  A.ok(features.length>=2);A.notDeepEqual(features[0][0],features[1][0]);
  const a=G.completion(d.root,0,x.ours.rows[0],x.foes.rows[0],0,0,0),b=G.completion(d.root,0,x.ours.rows[1],x.foes.rows[0],0,0,0);
  A.deepEqual(a.seed,b.seed);A.equal(a.steps[0][1],x.foes.rows[0]);A.equal(b.steps[0][1],x.foes.rows[0]);
  const after=G.context(d.root,0,0,d.e).grid.map(r=>r.map(c=>c.x));
  A.deepEqual(after,features);
 }finally{d.root.destroy();}
});
test('ranker rejects unsupported schema, nonfinite inputs, missing matrix rows, and uses declared robust aggregation',()=>{
 const model={schema:G.cfg.schema,view:'privileged-synthetic-joint-action',names:G.names,weights:G.names.map((x,i)=>i===0?2:0),bias:0};
 function c(v){return {x:G.names.map((x,i)=>i===0?v:0)};}
 const grid=[[c(2),c(-2)],[c(.3),c(.3)]];A.equal(Q.rank(model,grid).index,1);
 A.throws(()=>Q.predict({...model,schema:'wrong'},grid[0][0].x));A.throws(()=>Q.predict(model,[NaN]));A.throws(()=>Q.rank(model,[[c(0)],[c(0),c(1)]]));
});
