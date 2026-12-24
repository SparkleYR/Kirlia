'use strict';
// Public source metadata only; prior trial outcomes are never accessed.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),N=require('./native.cjs'),P=require('../meta_only/observed-sets.json'),R=require('../meta_only/registration-teams.json'),{build}=require('../preview_plan_race/common.cjs');
const cutoff='2026-12-05',approved=['6b0cc4d0e0b5cca158bc0701','6b0cca30ada8eea1c94d5c1d','6b0d71a9ada8eea1c94d5fa8','6b0e28fee0b5cca158bc15e7','6b15a32dc7486bd27a15f315','6b16c9a913afd1a674545fdf','6b17385210f9412be58b825a'];
const id=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,''),family=s=>{const a=N.dex.species.get(s);return a.exists?id(a.baseSpecies):null;},six=a=>{const b=a.map(x=>family(typeof x==='string'?x:x.species));return b.length===6&&b.every(Boolean)&&new Set(b).size===6?b.sort().join('|'):null;},hash=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
function raw(r){return r.sets.map(x=>({...P.species[x.family].sets[x.index],family:x.family,sourceKey:x.family+'/'+x.index}));}
function oldGroups(){const seen=new Set(require('../replacement_lab/exclusions.json')),accounts=new Set(),sources=[];
 const add=x=>{const k=six(x);if(k)seen.add(k);};
 function walk(x){if(Array.isArray(x)){if(x.length===6&&x.every(m=>typeof m==='object'&&typeof m?.species==='string'))add(x);else x.forEach(walk);}
 else if(x&&typeof x==='object'){
 if(typeof x.six==='string'&&x.six.split('|').length===6)add(x.six.split('|'));
 if(Array.isArray(x.species)&&x.species.length===6&&x.species.every(v=>typeof v==='string'))add(x.species);
 if(typeof x.playerKey==='string')accounts.add(x.playerKey);
 Object.values(x).forEach(walk);}}
 const paths=fs.readdirSync('tests/fixtures/competitive').filter(f=>f.endsWith('.json')).map(f=>'tests/fixtures/competitive/'+f).concat([
 'research/shared_slate_holdout/panel.json','research/oracle_v2/panel.json','research/terminal_race/panel.json','research/public_expectation/panel.json','research/early_forks/panel.json','research/replacement_lab/panel.json','research/replacement_lab/synthetic-panel.json','research/outer_replacement/panel.json','research/backline_audit/panel.json','research/preview_plan_race/evidence/panel.json','research/meta_validation/identity-only.json','research/terminal_holdout/source-lock.json']);
 for(const p of paths){if(!fs.existsSync(p))continue;const bytes=fs.readFileSync(p);sources.push({path:p,sha256:hash(bytes.toString())});walk(JSON.parse(bytes));}
 return {seen,accounts,sources};}
function fitAndPanel(){
 const {seen,accounts,sources}=oldGroups(),priorTrain=R.teams.filter(r=>P.events[r.event].date<=cutoff),oldAccounts=new Set(priorTrain.map(r=>r.playerKey)),oldSpecies=new Set(priorTrain.map(r=>six(raw(r)))),used=new Set(),usedEvent=new Set();
 const pool=R.teams.filter(r=>approved.includes(r.event)&&P.events[r.event].date>cutoff&&r.placing&&r.placing<=8&&!accounts.has(r.playerKey)&&!oldAccounts.has(r.playerKey)&&!oldSpecies.has(six(raw(r)))&&!seen.has(six(raw(r)))).map(x=>({...x,rows:raw(x),six:six(raw(x))}));
 const criteria=[
 ['Garchomp-Z',r=>r.some(m=>id(m.item)==='garchompitez')],
 ['Commander',r=>r.some(m=>id(m.species)==='dondozo')&&r.some(m=>id(m.ability)==='commander')],
 ['TrickRoom',r=>r.some(m=>m.moves.some(z=>id(z)==='trickroom'))],
 ['Snow',r=>r.some(m=>id(m.item)==='froslassite'||id(m.ability)==='snowwarning')],
 ['Rain',r=>r.some(m=>id(m.ability)==='drizzle')],
 ['Sun',r=>r.some(m=>id(m.item)==='charizarditey'||id(m.ability)==='drought')],
 ['FakeOut/Pivot',r=>r.some(m=>m.moves.some(z=>id(z)==='fakeout'))],
 ['General',()=>true]];
 const groups=[],unavailable=[];
 function pick(tag,pred){const xs=pool.filter(r=>!usedEvent.has(r.event)&&!used.has(r.playerKey)&&!seen.has(r.six)&&pred(r.rows)).sort((a,b)=>a.placing-b.placing||hash(['breadth2026-12-24-dev4',a.event,a.six]).localeCompare(hash(['breadth2026-12-24-dev4',b.event,b.six])));
 for(const r of xs){const variants=[0,1,2].map(k=>build(N.dex,r.rows,k)).map(t=>N.owner.team(t));if(variants.some(v=>!v.valid))continue;const row={tag,event:r.event,date:P.events[r.event].date,organizer:P.events[r.event].organizer,placing:r.placing,playerKey:r.playerKey,six:r.six,species:r.rows.map(z=>z.species),refs:r.sets,variants:variants.map(v=>v.team),source:P.events[r.event].standings,unknownPoints:r.rows.filter(z=>!z.sp).length};used.add(r.playerKey);usedEvent.add(r.event);seen.add(r.six);groups.push(row);return;}unavailable.push(tag);}
 for(const [tag,pred] of criteria)pick(tag,pred);
 const training=priorTrain.filter(r=>!used.has(r.playerKey)&&!groups.some(g=>g.six===six(raw(r))));return {panel:{native:N.owner.runtime.revision,cutoff,approved,sourceExclusions:sources,pool:pool.length,groups:groups.map((x,i)=>({...x,partition:i<2?'feasibility':'evaluation'})),unavailable,train:training.length,imputed:'Published joint fields retained. Unreported SP deterministic legal variant of 32/32/2 or 32/17/17. No human bring labels.',seeds:{feasibility:26711,evaluation:[35317,49331],rollout:[12413,32887,58711]}},training:{cutoff,teams:training.map(r=>({event:r.event,sets:raw(r)}))}};}
if(require.main===module){const v=fitAndPanel();fs.writeFileSync(path.join(__dirname,'panel.json'),JSON.stringify(v.panel,null,2)+'\n',{flag:'wx'});fs.writeFileSync('out/preview-training.json',JSON.stringify(v.training),{flag:'wx'});console.log(v.panel.pool,v.panel.train,v.panel.groups.map(r=>[r.tag,r.placing,r.event,r.partition]),v.panel.unavailable);}
module.exports={fitAndPanel};
