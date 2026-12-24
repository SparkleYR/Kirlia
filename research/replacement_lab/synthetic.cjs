'use strict';
const {owner,dex}=require('../../tools/strategy_eval.cjs'),p=require('../meta_only/observed-sets.json'),rt=require('../meta_only/registration-teams.json').teams,{createHash}=require('node:crypto');
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),priorCodes=require('./exclusions.json');
const families=s=>s.map(r=>r.family).sort(),key=s=>families(s).join('|'),early=rt.filter(r=>p.events[r.event].date<='2026-12-10'),ban=new Set([...priorCodes,...rt.map(r=>key(r.sets))]),pool=[...new Map(early.flatMap(r=>r.sets.map(v=>[v.family+'/'+v.index,v]))).values()];
const template=[['dondozo','tatsugiri'],['dondozo','tatsugiri'],['incineroar','rotom'],['rillaboom','primarina'],['farigiraf','torkoal'],['whimsicott','regidrago'],['pelipper','basculegion'],['tyranitar','excadrill']],names=['commanderA','commanderB','defensiveA','defensiveB','room','tailwind','rain','sand'];
function gen(){const rosters=[],missed=[];for(const [u,core] of template.entries()){
 const list=[...pool].map(q=>({q,h:hash(['replacement-synthetic1',u,q])})).sort((a,b)=>a.h.localeCompare(b.h)).map(z=>z.q);let seen=false;
 for(let off=0;off<96&&!seen;off++){const selected=[],items=new Set();const ok=q=>!selected.some(a=>a.family===q.family)&&!items.has(p.species[q.family].sets[q.index].item);const add=q=>{selected.push(q);items.add(p.species[q.family].sets[q.index].item);};
 for(const f of core){const q=list.filter(v=>v.family===f&&ok(v));if(q.length)add(q[off%q.length]);}
 if(selected.length!==core.length)continue;
 for(let j=0;j<list.length&&selected.length<6;j++){const q=list[(j+off*13)%list.length];if(ok(q))add(q);}
 const k=key(selected);if(selected.length!==6||ban.has(k)||rosters.some(r=>r.refs.filter(v=>selected.some(s=>v.family===s.family)).length>=5))continue;
 const team=selected.map(v=>{const s=p.species[v.family].sets[v.index],ph=s.moves.filter(m=>dex.moves.get(m).category==='Physical').length>=2;return {species:s.species,item:s.item,ability:s.ability,nature:s.nature,moves:s.moves,evs:{[ph?'atk':'spa']:32,hp:16,spe:18},level:50};});
 if(!owner.team(team).valid)continue;rosters.push({k:names[u],refs:selected,team});ban.add(k);seen=true;
 }if(!seen)missed.push(names[u]);}
 return {rosters,missed,seeds:[8117,62869],ordinalOrders:['1234','1256']};}
if(require.main===module)console.log(JSON.stringify(gen(),null,2));module.exports={gen};
