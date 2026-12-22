'use strict';
// Build locally from public standings; do not publish source sheets or raw player records.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{gunzipSync}=require('node:zlib');
const root=path.resolve(__dirname,'..'),resources=path.join(root,'src/python/kirlia/resources'),fixtures=path.join(root,'tests/fixtures/competitive');
const sim=require('../out/engine/md/upstream/dist/sim'),fmt='gen9championsvgc2026regmd',dex=sim.Dex.mod('champions');
const contract=[
 ['6b18276a13afd1a674546c27','arena7','MetaVGC Arena #7','2026-12-12'],
 ['6ad8edbe8a8383117e3f0baf','fight114',"Talon's FIGHT CLUB #114",'2026-12-18'],
 ['6b203e62d3a8bbad63669aa7','arena8','MetaVGC Arena #8','2026-12-19']
];
const hash=b=>createHash('sha256').update(b).digest('hex'),key=x=>x.map(v=>sim.toID(v)).sort().join('/'),read=f=>JSON.parse(fs.readFileSync(f)),gz=f=>JSON.parse(gunzipSync(fs.readFileSync(path.join(resources,f))));
function sources() {
 const field=gz('md-field.json.gz'),publicSheets=gz('md-opponent-evidence.json.gz'),pool={
 field:new Set(field.rosters.map(([s])=>key(s))), fieldContext:new Set(), public:new Set(publicSheets.top_sheets.map(t=>key(t.map(s=>s[0])))),
 fixture:new Set(),otherPreview:new Set(Object.keys(read(path.join(root,'docs/md-preview-challenge.json')).by_roster))};
 for(const [s,rows] of Object.entries(field.sheets))for(const [,partners] of rows)pool.fieldContext.add(key([s,...partners]));
 for(const file of ['md-synthetic-v1.json','md-clock-holdout-v1.json'])for(const r of read(path.join(fixtures,file)).rosters)pool.fixture.add(key(r.team.map(s=>s.species)));
 for(const r of read(path.join(fixtures,'md-external-smoke-20261222.json')).games)for(const s of Object.values(r.teams))pool.fixture.add(key(s));
 pool.fixture.add(key(read(path.join(resources,'md-practice.json')).sets.map(m=>m.name)));
 return {pool,publicSheets,field};
}
// Transparent simulation assumption: 32+32+2 public-nature based stat points, not the competitor's spread.
function fill(m) {
 const species=dex.species.get(m.id),nature=dex.natures.get(m.nature);
 if(!species.exists||!nature.exists||!m.item||!m.ability||!Array.isArray(m.attacks)||m.attacks.length!==4||new Set(m.attacks).size!==4)throw Error('incomplete or unknown public sheet');
 const counts={atk:0,spa:0};for(const s of m.attacks){const mv=dex.moves.get(s);if(!mv.exists)throw Error('unknown move');if(mv.category==='Physical')counts.atk++;if(mv.category==='Special')counts.spa++;}
 const attack=counts.atk===counts.spa?(species.baseStats.atk>=species.baseStats.spa?'atk':'spa'):(counts.atk>counts.spa?'atk':'spa');
 const main=nature.plus||attack,second=main==='spe'?attack:(nature.minus==='spe'||['def','spd'].includes(main)?'hp':'spe');
 const remainder=['hp','spd','def','spe','atk','spa'].find(v=>![main,second].includes(v));
 return {species:species.name,item:m.item,ability:m.ability,nature:nature.name,moves:m.attacks,level:50,evs:{[main]:32,[second]:32,[remainder]:2}};
}
function build(dir,cohort=1){
 if(![1,2].includes(cohort))throw Error("Unknown study cohort");
 const primary=cohort===2?build(dir,1).summary.rosters.map(r=>r.roster):[];
 const {pool,publicSheets,field}=sources(),registrations=[],provenance=[],seen=new Set();const sigs=new Set(Object.entries(field.sheets).flatMap(([s,vs])=>vs.map(v=>[s,...v[0]].join('/'))));
 for(const t of publicSheets.top_sheets)for(const m of t)sigs.add(m.join('/'));
 for(const [event,shortId,name,date] of contract){
  const id=cohort===2?shortId+"b":shortId;
  const raw=fs.readFileSync(path.join(dir,event+'.json')),a=JSON.parse(raw),excluded=[];
  if(publicSheets.event_ids.includes(event))throw Error('event in explicit training prior');
  for(const row of a.filter(x=>x.placing>0&&x.placing<=8).sort((a,b)=>a.placing-b.placing||a.player.localeCompare(b.player))){
   if(!row.decklist||row.decklist.length!==6){excluded.push([row.placing,'no complete sheet']);continue;}
   const team=row.decklist.map(fill),k=key(team.map(m=>m.species)),hits=Object.keys(pool).filter(x=>pool[x].has(k));
   if(hits.length||seen.has(k)){excluded.push([row.placing,hits.length?hits.join('+'):'within-panel duplicate']);continue;}
   if(cohort===2&&[...primary,...seen].some(v=>k.split('/').filter(m=>v.split('/').includes(m)).length>4)){
    excluded.push([row.placing,'shares five or six species with study roster']);continue;
   }
   const why=new sim.TeamValidator(fmt).validateTeam(structuredClone(team));if(why?.length){excluded.push([row.placing,why]);continue;}
   const sig=t=>[t.species,t.ability,t.item,t.nature,...t.moves.map(sim.toID).sort()].map(sim.toID).join('/');
   const sigCount=team.filter(t=>sigs.has(sig(t))).length;
   seen.add(k);registrations.push({id,lead:'1234',team});
   const base='https://play.limitlesstcg.com/tournament/'+event;
   provenance.push({id,name,date,event,place:row.placing,sheet:base+'/player/'+row.player+'/teamlist',standings:base+'/standings',details:base+'/details',source_sha256:hash(raw),players:a.length,roster:k,known_individual_signatures:sigCount,excluded});break;
  }
 }
 if(registrations.length!==contract.length)throw Error('missing qualifying roster');
 const panel={schema:1,format:fmt,rosters:registrations};
 return {panel,summary:{rosters:provenance,excludedPools:Object.fromEntries(Object.entries(pool).map(([k,v])=>[k,v.size])),panel_sha256:hash(JSON.stringify(panel,null,2)+'\n')}};
}
if(require.main===module){const [dir,out,cohortText="1"]=process.argv.slice(2),cohort=Number(cohortText);if(!dir||!out)throw Error('Usage: node tools/tournament_panel.cjs RAW_STANDINGS_DIR IGNORED_PANEL_OUTPUT');const {panel,summary}=build(dir,cohort);
 const pinned=read(path.join(fixtures,cohort===1?'md-tournament-provenance-v1.json':'md-tournament-provenance-secondary-v1.json'));
 if(summary.panel_sha256!==pinned.panel_sha256||summary.rosters.some((r,i)=>r.sheet!==pinned.rosters[i].sheet||r.place!==pinned.rosters[i].place||r.roster!==pinned.rosters[i].roster))
  throw Error('Selected registrations differ from frozen study; do not combine campaigns');
 for(const [i,r] of summary.rosters.entries())if(r.source_sha256!==pinned.rosters[i].source_sha256)console.error('Provider response bytes changed for '+r.id+'; selected registration digest and placement still match');
 fs.writeFileSync(out,JSON.stringify(panel,null,2)+'\n');console.log(JSON.stringify(summary,null,2));}
module.exports={fill,build,contract,sources};
