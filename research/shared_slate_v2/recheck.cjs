'use strict';
// Deterministic fresh generation on four prospectively indexed source groups.
// This is an end-to-end reproducibility check of the PRIMARY raw games, not new evidence for strength.
const fs=require('fs'),path=require('path'),{collect}=require('./teacher.cjs');
const groups=[0,17,44,58],eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),required=(v,m)=>{if(!v)throw Error(m);};
function recheck(man,src,out){
 const m=JSON.parse(fs.readFileSync(man)),cases=[];fs.mkdirSync(out,{recursive:false});
 for(const g of m.groups.filter(v=>groups.includes(v.id))){
  const p=JSON.parse(fs.readFileSync(path.join(src,'prefix-'+g.id+'.json'))),c=p.selected[0];if(!c){cases.push({group:g.id,missing:true});continue;}
  const id=g.id+'-'+c.seat+'-'+c.rev;collect(g,p,c,out);
  const read=(d,t)=>JSON.parse(fs.readFileSync(path.join(d,t+'-'+id+'.json')));
  const a=read(src,'public'),b=read(out,'public'),x=read(src,'oracle'),y=read(out,'oracle');
  required(eq(a,b),'Nonreproducible public labels '+id);delete x.elapsed_ms;delete y.elapsed_ms;required(eq(x,y),'Nonreproducible raw teacher '+id);
  cases.push({id,raw_terminal_games:x.teacher.reduce((n,w)=>n+w.terminal,0),matched_public_row:true,matched_private_grid_and_all_counts:true});
 }
 return {preset_groups:groups,cases};
}
module.exports={recheck};if(require.main===module)console.log(JSON.stringify(recheck(...process.argv.slice(2))));
