'use strict';
const path=require('path'),fs=require('fs'),{owner}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),O=require('../../tools/oracle_teacher_v2.cjs'),{raw}=require('./verify.cjs'),{stream}=require('../../src/python/kirlia/simulator/md_actions.cjs');
function mix(a,b){a=(a^b)>>>0;a=Math.imul(a^(a>>>16),0x45d9f3b);return (a^(a>>>16))>>>0;}
function legacy(b,i,actor,seed){const clone=O.load(O.snapshot(b),mix(seed,277));try{return O.portfolio(clone,i,arenaLegal(owner,clone,i),stream(mix(seed,2111)),actor).slice(0,4);}finally{clone.destroy();}}
function check(mfile,dir){
 const man=JSON.parse(fs.readFileSync(mfile)),rows=[];
 for(const g of man.groups){const p=JSON.parse(fs.readFileSync(path.join(dir,'prefix-'+g.id+'.json')));for(const c of p.selected){
  const k=g.id+'-'+c.seat+'-'+c.rev,read=t=>JSON.parse(fs.readFileSync(path.join(dir,t+'-'+k+'.json'))),z=read('oracle'),r=read('public');if(!z.alternate)continue;
  const bs=[raw(g.teams,g.seed,z.episode_prefix),raw(z.alternate.teams,g.seed,z.alternate.steps)];
  try{const seed=(g.query_seed+c.rev*277+c.seat*113)>>>0,privateLists=bs.map(b=>legacy(b,c.seat,c.actor,seed)),common=privateLists[0].filter(v=>privateLists[1].includes(v));
   rows.push({id:k,group:g.id,split:g.split,source:r.slate_sources,slate_legacy_cover:r.slate.map(c=>common.includes(c)),legacy_widths:privateLists.map(a=>a.length),legacy_common:common.length});
  }finally{bs.forEach(b=>b.destroy());}
 }}return rows;
}
module.exports={check};if(require.main===module)console.log(JSON.stringify(check(process.argv[2],process.argv[3])));
