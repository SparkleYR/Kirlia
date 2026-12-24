'use strict';
// Disclosed OTS membership metric solely on the two completed feasibility
// registrations. Does not score held evaluation groups or label human brings.
const fs=require('node:fs'),G=require('./game.cjs'),H=require('./hypotheses.cjs'),P=require('./panel.json'),T=require('../../out/preview-training-clean.json'),{sha}=require('../preview_plan_race/common.cjs'),{stream}=require('../../src/python/kirlia/simulator/md_actions.cjs'),id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const signatures=m=>[id(m.species),id(m.item),id(m.ability),id(m.nature),m.moves.map(id).sort().join('/')].join('|'),all=new Set(T.teams.flatMap(r=>r.sets.map(signatures))),whole=new Set(T.teams.map(r=>r.sets.map(signatures).sort().join('~'))),p=P.groups.filter(r=>r.partition==='feasibility'),rows=[];
for(const [i,a] of p.entries())for(const v of [0,2]){
 const other=p[1-i],own=a.variants[v],foeSpecies=other.species,salt='7aa-breadth-dev4',seed=parseInt(sha(JSON.stringify({own,species:foeSpecies,salt})).slice(0,8),16)%65536;
 let ws;try{ws=H.generate(H.fromTraining(T),foeSpecies,stream(seed^91),2);}catch(e){rows.push({i,v,reason:e.message});continue;}
 const known=other.variants[0].map(signatures),observed=ws.map(w=>new Set(w.team.map(signatures))),any=new Set(observed.flatMap(s=>[...s]));rows.push({i,v,exactSetTrainingSupport:known.filter(k=>all.has(k)).length,exactSetEitherWorld:known.filter(k=>any.has(k)).length,exactWholeTrainingSupport:whole.has([...known].sort().join('~')),exactWholeAnyWorld:observed.some(s=>known.every(k=>s.has(k))),donorOverlap:ws.map(w=>w.donorOverlap),pointsVerified:0});
}
console.log(JSON.stringify(rows,null,2));
