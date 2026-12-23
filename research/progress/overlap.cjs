'use strict';
// Post-seal sensitivity; no game outcomes or holdout substitutions.
const fs=require('node:fs'),path=require('node:path'),{sim}=require('../../tools/strategy_eval.cjs'),{familySix,overlap}=require('../../tools/progress_holdout_panel.cjs');
const root=path.join(__dirname,'../..'),dex=sim.Dex.mod('champions');
function audit(){
 const all=new Map();for(const f of fs.readdirSync(path.join(root,'docs')).filter(v=>v.endsWith('.json')).sort()){
  const txt=fs.readFileSync(path.join(root,'docs',f),'utf8');
  for(const [,k] of txt.matchAll(/"([a-z0-9]+(?:\/[a-z0-9]+){5})"/g)){
   if(k.split('/').every(s=>dex.species.get(s).exists)){const v=all.get(k)||new Set();v.add(f);all.set(k,v);}
  }
 }
 const panel=require('../../tests/fixtures/competitive/md-progress-holdout-v1.json'),checks=panel.registrations.map(r=>{
  const fam=r.family.split('/'),arr=Array.from(all,([k,src])=>({n:overlap(familySix(k),fam),k,src:[...src]})).sort((a,b)=>b.n-a.n||a.k.localeCompare(b.k));
  return {id:r.id,maximum:arr[0].n,hits:arr.filter(x=>x.n>=5)};
 });
 return {docs_sixes:all.size,checks};
}
module.exports={audit};if(require.main===module)console.log(JSON.stringify(audit(),null,2));
