'use strict';
const fs=require('node:fs'),{runtime}=require('../../../tools/offline_arena.cjs'),{stream}=require('../../../src/python/kirlia/simulator/md_actions.cjs');
const base=require('../generate.cjs'),{names,encode}=require('./relations.cjs');
const cfg={...base.cfg,version:'value-dev-extension-1',train:64,calibrate:12,evaluate:20,preservation:16,repeats:24,start:28001};
const shuffle=(xs,r)=>{xs=xs.slice();for(let j=xs.length-1;j>0;j--){const k=Math.floor(r()*(j+1));[xs[j],xs[k]]=[xs[k],xs[j]];}return xs;};
const id=m=>String(m??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function panel(owner){
 const old=base.panel(owner),used=new Set(old.flatMap(g=>g.teams.flatMap(base.fours)));
 const pool=[...new Map(require('../../../tests/fixtures/competitive/md-synthetic-v1.json').rosters.filter(r=>r.split==='development').flatMap(r=>r.team).map(m=>[JSON.stringify(m),m])).values()];
 const groups=[],rnd=stream(6183571);
 for(const split of ['train','calibrate','evaluate','preservation'])for(let g=0;g<cfg[split];g++){const teams=[];for(let side=0;side<2;side++){
  let ok=false;for(let a=0;a<5000&&!ok;a++){const team=[],sp=new Set(),it=new Set();for(const m of shuffle(pool,rnd)){
   if(team.length===6)break;if(sp.has(id(m.species))||m.item&&it.has(id(m.item)))continue;team.push(m);sp.add(id(m.species));if(m.item)it.add(id(m.item));
  }const keys=base.fours(team);if(keys.some(k=>used.has(k))||!owner.team(team).valid)continue;keys.forEach(k=>used.add(k));teams.push(team);ok=true;
  }if(!ok)throw Error('Cannot construct further disjoint four-compositions');}
  groups.push({split,group:groups.length,teams});
 }
 return groups;
}
if(require.main===module){const o=runtime(),groups=panel(o);if(o.runtime.revision!==cfg.native)throw Error('Wrong revision');const [mode,a,b]=process.argv.slice(2),rows=groups.filter(g=>g.split!=='preservation');
 if(mode==='--manifest')fs.writeFileSync(a,JSON.stringify({cfg,names,groups:rows,preservation:groups.filter(g=>g.split==='preservation')},null,2)+'\n');
 else if(mode==='--shard'){const [i,n]=[Number(a),Number(b)];if(!Number.isInteger(i)||!Number.isInteger(n)||i<0||i>=n)throw Error('Invalid shard');for(const g of rows)if(g.group%n===i)for(let k=0;k<cfg.repeats;k++)process.stdout.write(JSON.stringify(base.run(o,g,k,{...cfg,encode}))+'\n');}
 else if(mode==='--groups'){const ids=new Set(String(a).split(',').map(Number));if(!ids.size||[...ids].some(id=>!Number.isInteger(id)||id<0||id>=rows.length))throw Error('Invalid groups');for(const g of rows)if(ids.has(g.group))for(let k=0;k<cfg.repeats;k++)process.stdout.write(JSON.stringify(base.run(o,g,k,{...cfg,encode}))+'\n');}
 else throw Error('Use --manifest FILE or --shard INDEX COUNT or --groups IDS');}
module.exports={cfg,panel};
