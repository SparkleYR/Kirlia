'use strict';
const fs=require('fs'),zlib=require('zlib'),crypto=require('crypto'),{owner}=require('../../tools/strategy_eval.cjs'),{stream}=require('../../src/python/kirlia/simulator/md_actions.cjs');
const B=require('../value_v2/generate.cjs'),E=require('../value_v2/expansion/generate.cjs'),Q=require('../value_v2/qstudy/generate.cjs');
const v1=require('../teacher-transfer-v1/manifest.json'),v1held=JSON.parse(zlib.gunzipSync(fs.readFileSync(require.resolve('../distillation_v2/evidence/held-manifest.json.gz')))),real=require('../oracle_v2/panel.json');
const dex=owner.sim.Dex.mod('champions'),id=owner.sim.toID,sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const cfg={schema:'teacher-shared-slate-2',simulator:'362d3972f02ecc7a1cf69de7d4415e37754202df',groups:64,train:44,calibrate:12,blocks:16,width:6,phase_cap:240};
function fours(six){const a=[];for(let i=0;i<3;i++)for(let j=i+1;j<4;j++)for(let k=j+1;k<5;k++)for(let l=k+1;l<6;l++)a.push([i,j,k,l].map(t=>id(dex.species.get(six[t].species).baseSpecies)).sort().join('/'));return a;}
function shuffle(a,r){a=a.slice();for(let j=a.length-1;j>0;j--){let k=r()*(j+1)|0;[a[k],a[j]]=[a[j],a[k]];}return a;}
function manifest(){
 if(owner.runtime.revision!==cfg.simulator)throw Error('M-D native pin');
 const prior=[...v1.groups,...v1held.groups,...B.panel(owner),...E.panel(owner),...Q.panel()].flatMap(g=>g.teams).concat(real.rosters.map(r=>r.team));
 const excluded=new Set(prior.flatMap(fours)),n=excluded.size,dev=require('../../tests/fixtures/competitive/md-synthetic-v1.json').rosters.filter(r=>r.split==='development'),pool=[...new Map(dev.flatMap(g=>g.team).map(m=>[sha(m),m])).values()],r=stream(7324901),groups=[];
 for(let g=0;g<cfg.groups;g++){
  const teams=[],core_families=[];
  for(let i=0;i<2;i++){const source=dev[(g*7+i*5+Math.floor(g/9))%dev.length];let found=false;
   for(let k=0;k<9000&&!found;k++){const team=[],sp=new Set(),it=new Set(),fixed=k<48?source.team.slice(0,2):[];
    for(const m of [...fixed,...shuffle(pool,r)]){if(team.length===6)break;const s=id(dex.species.get(m.species).baseSpecies),t=id(m.item);
     if(sp.has(s)||t&&it.has(t))continue;sp.add(s);if(t)it.add(t);team.push(m);}
    if(team.length<6||fours(team).some(x=>excluded.has(x))||!owner.team(team).valid)continue;
    fours(team).forEach(x=>excluded.add(x));teams.push(team);core_families.push(k<48?source.archetype:'random-development');found=true;
   }if(!found)throw Error('Fresh registration exhausted');
  }
  groups.push({id:g,split:g<44?'train':g<56?'calibrate':'evaluate',seed:32107+g*211,query_seed:154713811+g*111717,teams,core_families});
 }
 return {cfg,groups,excluded_prior_possible_fours:n,new_possible_fours:excluded.size-n};
}
module.exports={manifest,cfg,fours};
if(require.main===module)fs.writeFileSync(process.argv[2],JSON.stringify(manifest())+'\n',{flag:'wx'});
