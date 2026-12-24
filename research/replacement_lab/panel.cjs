'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');const {owner,dex}=require('../../tools/strategy_eval.cjs'),C=require('../meta_only/observed-sets.json'),D=require('../meta_only/registration-teams.json'),dev=require('../terminal_race/panel.json');
const hash=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
const six=ss=>ss.map(s=>s.family).sort().join('|'),setOf=r=>r.sets.map(x=>C.species[x.family].sets[x.index]);
const sp=s=>{const phy=s.moves.map(x=>dex.moves.get(x)).filter(x=>x.category==='Physical').length>1;return {...s,evs:{hp:32,[phy?'atk':'spa']:32,spe:2},level:50};};
function choose(exclusions){
 const dup=new Set([...D.teams.filter(r=>C.events[r.event].date<='2026-12-13').map(r=>six(r.sets)),...dev.rosters.map(r=>six(r.refs)),...exclusions]);
 const accounts=new Set(D.teams.filter(r=>C.events[r.event].date<='2026-12-13').map(r=>r.playerKey)),used=new Set(),events=new Set(),pool=D.teams.filter(r=>r.placing>=1&&r.placing<=16&&C.events[r.event].date>='2026-12-14'&&!dev.rosters.some(t=>t.event===r.event)&&!accounts.has(r.playerKey)&&!dup.has(six(r.sets))).sort((a,b)=>hash(['replacement-dev1',a.event,a.sets]).localeCompare(hash(['replacement-dev1',b.event,b.sets])));
 const strata=[['commander',t=>t.some(m=>m.ability==='Commander')&&t.some(m=>m.species==='Dondozo')],['priority',t=>t.some(m=>m.moves.includes('Fake Out'))],['defensive',t=>t.some(m=>m.moves.some(z=>['Parting Shot','Recover','Haze','Wide Guard','Follow Me'].includes(z)))],['dragon',t=>t.some(m=>m.moves.some(z=>['Draco Meteor','Dragon Energy','Dragon Claw'].includes(z)))],['weather',t=>t.some(m=>['Drizzle','Drought','Snow Warning','Sand Stream'].includes(m.ability))],['open',()=>true]];
 const rosters=[],absent=[];for(const [k,pred] of strata){const r=pool.find(r=>!used.has(six(r.sets))&&!events.has(r.event)&&!accounts.has(r.playerKey)&&pred(setOf(r))&&owner.team(setOf(r).map(sp)).valid);if(!r){absent.push(k);continue;}
 used.add(six(r.sets));accounts.add(r.playerKey);events.add(r.event);rosters.push({k,event:r.event,place:r.placing,refs:r.sets,team:setOf(r).map(({species,item,ability,nature,moves})=>sp({species,item,ability,nature,moves}))});}
 return {rosters,absent,excludedSix:exclusions.length,seeds:[13043,52363],ordinalOrders:['1234','5613']};
}
if(require.main===module)console.log(JSON.stringify(choose(require('./exclusions.json')),null,2));module.exports={choose};
