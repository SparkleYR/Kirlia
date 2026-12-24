'use strict';
const fs=require('node:fs'),path=require('node:path'),G=require('./game.cjs'),R=require('./race.cjs'),{sha}=require('./common.cjs');
const read=f=>JSON.parse(fs.readFileSync(path.join(__dirname,'out',f))),hashFile=f=>sha(fs.readFileSync(f));
const sources=['seal.cjs','common.cjs','policy.cjs','game.cjs','hypotheses.cjs','race.cjs','campaign.cjs','out/panel.json','out/training.json'];
function seal(){
 const lock={schema:'preview-race-lock-v1',budgetMs:[3000,18000],native:G.owner.runtime.revision,sources:Object.fromEntries(sources.map(f=>[f,hashFile(path.join(__dirname,f))])),seed:[44829,55103],previewSeed:'Independent deterministic hash of own registration + public opposing species; never actual battle random seed'};
 fs.writeFileSync(path.join(__dirname,'out/lock.json'),JSON.stringify(lock,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(lock));}
function grid(panel){const g=[];for(let i=0;i<panel.selected.length;i++)for(const seedIndex of [0,1])for(const swap of [false,true]){
 const j=(i+1+seedIndex)%panel.selected.length;g.push({i,j,seedIndex,swap});}return g;}
async function cell(panel,c,lock){
 const {i,j,seedIndex,swap}=c,a=panel.selected[i],b=panel.selected[j],
  // Independent truth spreads and public registration orders, implied by lock
  // before outcomes. The preview chooser is *never* given b.variants.
  own=a.variants[seedIndex?1:0],source=b.variants[seedIndex?0:1],other=seedIndex?[...source.slice(2),...source.slice(0,2)]:source,
  foeSpecies=other.map(m=>m.species),ownSpecies=own.map(m=>m.species),
  oppRank=G.rankPlans(other,ownSpecies),oppBring=seedIndex?oppRank.find(x=>G.lead(x.order)!==G.lead(oppRank[0].order)&&G.four(x.order)!==G.four(oppRank[0].order)).order:oppRank[0].order,
  seeds=lock.seed[seedIndex]+i*37+j*11,mode=seedIndex?'reserve':'pressure',anchor=G.rankPlans(own,foeSpecies)[0].order;
 const request={ownTeam:own,foeSpecies,trainingHash:lock.sources['out/training.json']};
 const previews={};for(const budgetMs of [...lock.budgetMs].sort((a,b)=>swap?b-a:a-b))previews[budgetMs]=await R.choose(request,budgetMs);
 const outcomes={};for(const plan of [...new Set([anchor,...Object.values(previews).map(p=>p.order)])]){
  const r=G.terminal([own,other],[plan,oppBring],['balanced',mode],seeds,swap,{tape:true});G.verify([own,other],seeds,swap,r);outcomes[plan]=r;}
 return {c,ok:true,team:a.id,opponent:b.id,archetype:b.tag,order:oppBring,mode,seed:seeds,anchor,previews,outcomes};
}
async function main(){
 const [cmd,a,b,c]=process.argv.slice(2);
 if(cmd==='seal')return seal();const p=read('panel.json'),lock=read('lock.json'),g=grid(p);
 for(const [f,h] of Object.entries(lock.sources))if(hashFile(path.join(__dirname,f))!==h)throw Error('Unsealed '+f);
 if(cmd==='grid'){console.log(JSON.stringify(g,null,2));return;}
 if(cmd!=='shard')throw Error('seal | grid | shard START STRIDE NEW-DIR');
 const start=+a,stride=+b;if(!Number.isInteger(start)||!Number.isInteger(stride)||start<0||start>=stride||stride<1)throw Error('Invalid shard');
 fs.mkdirSync(c,{recursive:true});
 for(let k=start;k<g.length;k+=stride){
  const f=path.join(c,String(k).padStart(3,'0')+'.json');fs.closeSync(fs.openSync(f+'.started','wx'));
  let r;try{r=await cell(p,g[k],lock);}catch(e){r={c:g[k],ok:false,error:e.stack};}
  fs.writeFileSync(f,JSON.stringify(r)+'\n',{flag:'wx'});
  console.log(k,r.ok?JSON.stringify({anchor:r.anchor,arms:Object.fromEntries(Object.entries(r.previews).map(([budget,q])=>[budget,[q.order,q.reason,q.games,Math.round(q.decisionMs)]])),score:Object.fromEntries(Object.entries(r.outcomes).map(([plan,game])=>[plan,game.score]))}):r.error);
 }
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});module.exports={grid,cell};
