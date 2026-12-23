'use strict';
// Output contains imputed builds for offline evaluation, not a genuine team sheet.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {fill,sources}=require('./tournament_panel.cjs');
const sim=require('../out/engine/md/upstream/dist/sim'),format='gen9championsvgc2026regmd';
const base=path.join(__dirname,'..'),fixture=path.join(base,'tests/fixtures/competitive');
const read=f=>JSON.parse(fs.readFileSync(path.join(fixture,f),'utf8'));
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const str=x=>JSON.stringify(x,null,2)+'\n';
const seed='kirlia-md-online-20261222-v3';
function choices(mon,field,top){
 const s=sim.toID(mon.slug),opts=new Map(),shown=(mon.moves||[]).map(sim.toID);
 if(shown.length!==0&&shown.length!==4)return [];
 for(const [set,weight] of [...(field.sheets[s]||[]).map(([set,_,count])=>[set,count]),...top.filter(x=>x[0]===s).map(x=>[x.slice(1),1])]){
  const [ability,item,nature,...moves]=set,a=mon.ability?sim.toID(mon.ability):ability;
  const selected=shown.length?shown:moves;
  if(!item||selected.length!==4)continue;
  let m;try{m=fill({id:s,ability:a,item,nature,attacks:selected});}catch{continue;}
  const k=JSON.stringify(m),sort=[shown.filter(x=>moves.includes(x)).length,Number(a===ability),weight];
  const val={m,k,sort};
  if(!opts.has(k)||compare(val,opts.get(k))<0)opts.set(k,val);
 }
 return [...opts.values()].sort(compare).map(v=>v.m);
}
function compare(a,b){return b.sort[0]-a.sort[0]||b.sort[1]-a.sort[1]||b.sort[2]-a.sort[2]||(a.k<b.k?-1:a.k>b.k?1:0);}
function build(){
 const {pool,publicSheets,field}=sources(),top=publicSheets.top_sheets.flat(),frame=read('md-ladder-frame-v3.json');
 const seen=[...['md-tournament-provenance-v1.json','md-tournament-provenance-secondary-v1.json'].flatMap(f=>read(f).rosters.map(t=>t.roster)),...read('md-elite-panel-v2.json').events.map(e=>e.registration)];
 const sig=new Set([...Object.entries(field.sheets).flatMap(([s,vs])=>vs.map(([v])=>[s,...v].join('/'))),...top.map(t=>t.join('/'))]);
 const audit=[],rosters=[],players=new Set(),validator=new sim.TeamValidator(format);
 const ordered=frame.rows.map(e=>({...e,h:digest(seed+':'+e.post)})).sort((a,b)=>a.h.localeCompare(b.h));
 for(const e of ordered){
  const composition=e.mons.map(m=>sim.toID(m.slug)).sort(),k=composition.join('/');
  const row={post:e.post,rating:e.rating,date:e.date,species_six:k};audit.push(row);
  if(rosters.length===4){row.reason='after draw complete';continue;}
  if(players.has(e.player_group)){row.reason='duplicate author';continue;}
  const hits=Object.entries(pool).filter(([,rows])=>rows.has(k)).map(([n])=>n);
  if(hits.length){row.reason='known six: '+hits.join(',');continue;}
  if(seen.some(g=>g.split('/').filter(m=>composition.includes(m)).length>=5)){row.reason='within one species of earlier evaluated registration';continue;}
  const options=e.mons.map(m=>choices(m,field,top));
  if(options.some(opt=>!opt.length)){row.reason='incomplete species build priors';continue;}
  // Per-slot legality checked using the native validator. A legal team must also pass its full
  // team check (includes Item Clause, bans, registration and species rules) at the leaf.
  const valid=options.map(set=>set.filter(m=>!validator.validateSet(structuredClone(m),{})?.length));
  const solve=(team,used)=>{
   if(team.length===6)return validator.validateTeam(structuredClone(team))?.length?null:team;
   for(const c of valid[team.length]){
    if(used.has(c.item))continue;
    const found=solve([...team,c],new Set([...used,c.item]));if(found)return found;
   }return null;
  };
  const team=solve([],new Set());if(!team){row.reason='no compatible native-legal build';continue;}
  const id='rated-'+(rosters.length+1);
  players.add(e.player_group);seen.push(k);rosters.push({id,lead:'1234',team});
  Object.assign(row,{id,known_full_signatures:team.filter(t=>sig.has([t.species,t.ability,t.item,t.nature,...t.moves.map(sim.toID).sort()].map(sim.toID).join('/'))).length,
   disclosed_abilities:e.mons.filter(m=>m.ability).length,disclosed_moves:e.mons.reduce((n,m)=>n+m.moves.length,0)});
 }
 if(rosters.length!==4)throw Error('Insufficient sealed eligible players: '+JSON.stringify(audit));
 const panel={schema:3,format,rosters};return {panel,report:{seed,sha256:digest(str(panel)),rows:audit}};
}
if(require.main===module){const {panel,report}=build();const expected=read('md-ladder-draw-v3.json');
 if(str(report)!==str(expected))throw Error('Sealed draw changed; do not combine experiments');
 fs.writeFileSync(path.join(base,'out/random-v3-panel.json'),str(panel));console.log(str(report));}
module.exports={build,choices,seed};
