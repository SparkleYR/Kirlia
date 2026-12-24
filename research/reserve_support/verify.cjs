'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),assert=require('node:assert/strict'),T=require('../outer_replacement/trial.cjs'),B=require('../backline_audit/trial.cjs'),{step,dex}=require('../../tools/strategy_eval.cjs'),{fam}=require('../backline_audit/panel.cjs'),{publicLines}=require('../../tools/offline_arena.cjs'),{reserveSupport}=require('./support.cjs');
// Independent scoring intentionally reads true simulated registration and
// selected four after keeping only public-prefix inputs in the tested API.
function read(name){return JSON.parse(z.gunzipSync(fs.readFileSync(path.join(__dirname,'../'+name))));}
const groups=[{file:'backline_audit/first.json.gz',create:(c)=>{const o=B.create(c);return {b:o.b,truth:o.actual};}},{file:'outer_replacement/first-0.json.gz',create:T.origin},{file:'outer_replacement/first-1.json.gz',create:T.origin}];
const out={games:0,usable:0,unknown:0,unknownReasons:{},preview:0,oneSeen:0,twoSeen:0,threeSeen:0,fourSeen:0,forcing:0,forcingBoth:0,simultaneous:0,terminal:0};
for(const g of groups)for(const x of read(g.file).games){assert(!x.failed);const {b,truth}=g.create(x.c),i=x.c.seat;try{let slots=0;for(let j=0;j<=x.steps.length;j++){const r=reserveSupport({dex,publicLines:publicLines(b),seat:i});if(r.status==='unknown'){out.unknown++;out.unknownReasons[r.reason]=(out.unknownReasons[r.reason]||0)+1;}else {out.usable++;const family=s=>s.map(fam).sort().join('|'),truthKey=family(truth.filter(f=>!r.confirmed.map(fam).includes(f))),covered=r.possible.some(p=>family(p)===truthKey);
 assert(covered,'native true bring outside allowed support: '+JSON.stringify({c:x.c,r,truth}));assert(r.confirmed.every(v=>truth.includes(fam(v))));
 const k=['preview','oneSeen','twoSeen','threeSeen','fourSeen'][r.confirmed.length];out[k]++;
 if(b.sides[i].activeRequest?.forceSwitch?.some(Boolean)){out.forcing++;if(b.sides[i].activeRequest.forceSwitch.every(Boolean))out.forcingBoth++;if(b.sides[1-i].activeRequest?.forceSwitch?.some(Boolean))out.simultaneous++;}
 if(b.ended)out.terminal++;
 }if(j<x.steps.length)step(b,x.steps[j]);}assert(b.ended);out.games++;}finally{b.destroy();}}
console.log(JSON.stringify(out,null,2));
