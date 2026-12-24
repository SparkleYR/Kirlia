'use strict';
const {owner,dex}=require('../../tools/strategy_eval.cjs'),p=require('../meta_only/observed-sets.json'),reg=require('../meta_only/registration-teams.json').teams,crypto=require('node:crypto');
const H=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex'),fam=n=>dex.toID(dex.species.get(n).baseSpecies),key=f=>[...f].sort().join('|');
const templates=[['rain','pelipper','archaludon'],['sun','charizard','venusaur'],['snow','froslass','regice'],['sand','tyranitar','excadrill'],['commander','dondozo','tatsugiri'],['room','farigiraf','torkoal'],['tailwind','whimsicott','regidrago'],['screens','grimmsnarl','gholdengo'],['defensive','milotic','incineroar'],['terrain','rillaboom','sneasler'],['redirect','maushold','annihilape'],['mega','garchomp','rotom']];
function generate(additional,{salt='backline-postdev-salt51',tags=null,exclude=[]}={}){
 const previous=[...new Set([...require('../replacement_lab/exclusions.json'),...additional,...exclude,...require('../replacement_lab/synthetic-panel.json').rosters.map(r=>key(r.refs.map(x=>x.family))),...require('../replacement_lab/panel.json').rosters.map(r=>key(r.refs.map(x=>x.family))),...require('../terminal_race/panel.json').rosters.map(r=>key(r.team.map(m=>fam(m.species)))),...require('../oracle_v2/panel.json').rosters.map(r=>key(r.team.map(m=>fam(m.species)))),...require('../shared_slate_holdout/panel.json').rosters.map(r=>key(r.team.map(m=>fam(m.species))))])];
 const known=new Set(reg.map(r=>key(r.sets.map(s=>s.family)))),pool=[...new Map(reg.filter(r=>p.events[r.event].date<='2026-12-10').flatMap(r=>r.sets.map(x=>[x.family+'/'+x.index,x]))).values()];
 const rows=[],missing=[];
 for(const [tag,...core] of templates){if(tags&&!tags.includes(tag))continue;const list=pool.map(q=>[H([salt,tag,q]),q]).sort((a,b)=>a[0].localeCompare(b[0])).map(x=>x[1]);let found=false;
 for(let t=0;t<160&&!found;t++){const refs=[],items=new Set();const ok=q=>!refs.some(v=>v.family===q.family)&&(!p.species[q.family].sets[q.index].item||!items.has(p.species[q.family].sets[q.index].item));const add=q=>{refs.push(q);items.add(p.species[q.family].sets[q.index].item);};
 for(const f of core){const poss=list.filter(q=>q.family===f&&ok(q));if(poss.length)add(poss[t%poss.length]);}if(refs.length<2)continue;
 for(let j=0;refs.length<6&&j<list.length;j++){const r=list[(j+t*37)%list.length];if(ok(r))add(r);}
 const fs=refs.map(q=>q.family),six=key(fs);if(known.has(six)||previous.some(s=>s.split('|').filter(f=>fs.includes(f)).length>=5))continue;
 const team=refs.map((q,i)=>{const u=p.species[q.family].sets[q.index],phy=u.moves.filter(m=>dex.moves.get(m).category==='Physical').length>=2;return {species:u.species,item:u.item,ability:u.ability,moves:u.moves,nature:u.nature||'Serious',evs:u.sp||{[phy?'atk':'spa']:32,hp:16,spe:18},level:50};});
 if(!owner.team(team).valid)continue;rows.push({tag,core,six,refs,team});previous.push(six);found=true;
 }if(!found)missing.push(tag);}
 return {rows,missing,referenceSources:{registrationSixes:known.size,otherPublicGroups:previous.length-rows.length},seeds:[8501,34429,61717],bringMethods:['random','core','public-type']};
}
module.exports={generate,H,fam,key};
if(require.main===module)console.log(JSON.stringify(generate(require('./other-sixes.json')),null,2));
