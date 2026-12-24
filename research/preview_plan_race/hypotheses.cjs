'use strict';
const {id,sha,build}=require('./common.cjs'),G=require('./game.cjs');
// Training file contains *only* earlier, group-purged registrations. Produce
// whole-world hypotheses by preserving a high-overlap donor core, then fill
// missing species with other actually recorded complete individual sets.
// Absent legal evidence never yields a fabricated 'typical' set.
function fromTraining(data){const by=new Map();for(const r of data.teams)for(const m of r.sets){const i=id(m.species);if(!by.has(i))by.set(i,new Map());const key=JSON.stringify(m),p=by.get(i);const x=p.get(key)||{set:m,n:0};x.n++;p.set(key,x);}
 return {rows:data.teams,by:new Map([...by].map(([i,v])=>[i,[...v.values()].sort((a,b)=>b.n-a.n||sha(JSON.stringify(a.set)).localeCompare(sha(JSON.stringify(b.set))))]))};}
const sample=(rows,r)=>{let x=r()*rows.reduce((n,a)=>n+a.n,0);for(const row of rows){x-=row.n;if(x<=0)return row.set;}return rows.at(-1)?.set;};
function generate(training,publicSix,rng,n){
 const ids=publicSix.map(id);if(ids.length!==6||new Set(ids).size!==6||ids.some(i=>!training.by.has(i)))throw Error('Incomplete source-backed species support');
 const dones=new Set(),worlds=[];
 const donors=training.rows.map(r=>({r,n:r.sets.filter(m=>ids.includes(id(m.species))).length})).filter(x=>x.n>=2).sort((a,b)=>b.n-a.n);
 if(!donors.length)throw Error('No observed partner core match');
 const near=donors.slice(0,Math.min(80,Math.max(12,donors.filter(x=>x.n===donors[0].n).length)));
 for(let tries=0;tries<n*160&&worlds.length<n;tries++){
   const donor=near[Math.floor(rng()*near.length)],chosen=new Map(),items=new Set();
   for(const m of donor.r.sets)if(ids.includes(id(m.species))){chosen.set(id(m.species),m);if(m.item)items.add(id(m.item));}
   for(const k of ids){if(chosen.has(k))continue;const rows=training.by.get(k).filter(x=>!x.set.item||!items.has(id(x.set.item)));if(!rows.length)continue;
    const set=sample(rows,rng);chosen.set(k,set);if(set.item)items.add(id(set.item));}
   if(chosen.size!==6)continue;
   const sets=ids.map(i=>chosen.get(i));
   const getMega=x=>x.formOnMega||'';
   if(!sets.some(m=>getMega(m)))continue; // choose a coherent Mega core instead of unjustified no-Mega baseline
   const team=build(G.dex,sets,worlds.length%3),key=sha(JSON.stringify(team));
   if(dones.has(key))continue;
   const v=G.owner.team(team);if(!v.valid)continue;worlds.push({team:v.team,donorOverlap:donor.n,hash:key});dones.add(key);
 }
 if(worlds.length<n)throw Error('Not enough distinct legal full-roster hypotheses: '+worlds.length+'/'+n);
 return worlds;
}
module.exports={fromTraining,generate};
