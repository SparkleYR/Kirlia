'use strict';
// Offline-only: derive prospectively selected registrations without any simulated outcomes.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto');
const {owner,sim}=require('./strategy_eval.cjs'), {fill,sources}=require('./tournament_panel.cjs'),{tags:oldTags}=require('./recovery_campaign_panel.cjs');
const ROOT=path.join(__dirname,'..'),DIR=path.join(ROOT,'tests/fixtures/competitive');
const EVENTS=[
 ['pomelo','6b2a35eeef9304f9b97ab4e4','Pomelo Late Night Practice'],
 ['fanatics','6b283612d5f70d6bd1a1d347','Tuesday Throwdowns #6'],
 ['navidad','6b24196dd3a8bbad6366bf15','VGC Especial de Navidad','Organizer requires gifted Pokémon to be fielded'],
 ['neme','6b212e910b0fde77631dea2f','Neme Weekly M-D Tour #79'],
 ['umbre','6b21b651d3a8bbad6366aa95','VGC UmbreNews #45'],
 ['valkrix','6b1ef0900b0fde77631dd3c2','Valkrix Rising Champions League #16'],
 ['chaos','6b1eaf4e0b0fde77631dd0b8','Chaos League Sunday Slam #123']];
// Five-species signatures exclude externally supplied diagnostic lineups without recording their teams.
const diagnosticFive=new Set([
 "06287a5525ac3324222857e9d9cda334995e409389a8c6b2e57b12ba7664aadb",
 "101b5b38b494111f041d9dc44f82d98f3eea57aeb34ba063c9fac73c16b947c9",
 "149f27388d43628c95f03f87c69fab2eef9c7af71a2deb5da73cb93726e95c7b",
 "17706eed3cb87d27fcf415d99813f6bbfe7af51f51eeb7cb52a18f890e52eb81",
 "1a6d48c3400f7394c023b93a9b6956dbbd46344cead9028da3e1ba0b5aea1ce0",
 "32e2166dde86974197365f209649402af3135db2b6f64ed2fb8ea9d74b3947f8",
 "4193ee8ec417bf4f2e2167cf9038d0299439e16607941e287b43b1e8240f75e9",
 "4360bbd7c9ca580b973f5b36604bae61362d32da838009596e271b0f0031ccf9",
 "440966302e99d8c487fb3c879eb3d7b1713b1ad20ff5ebf451cc36af2ee59192",
 "51e30b3907684df4966277d2d170ddffd4bea08d78cb65a1f2923ae1108c3f44",
 "7265d77586d28bb5a9bfc4ce07f09abe651acff23b5f4be706c31766112e95e8",
 "74edca8f23af8c6fe3c01418ea0119107b5571cfd4cf24d9f3f8dd5251f8784e",
 "8990a01486713f4851fbb01084b2dd64ea2e5135e10d479835ac6595bd4fe025",
 "940074796f3114e50fc26162ae1b915a80918a7d1bb5235c368f6755f4c10be3",
 "bc55db718b546f7b692ba364f10001d3b9435926fd05c6ea1c9a9487d4a6ae5c",
 "c913af0753e4b22cce18b7e50a6b3210639d33c0b36ec2e85867b105835d5f16",
 "e205f1d5ca36daa42284ace8136483ab8ce4ccad66c1592c7d18c96c82a58c27",
 "ea5ae889fddce98b806050e601a9d70c0cd61d9154b6f7da92bcb997c3abeea5"
]);
const diagnosticNear=fam=>fam.some((_,i)=>diagnosticFive.has(sha(fam.filter((_,j)=>j!==i).sort().join('/'))));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=f=>JSON.parse(fs.readFileSync(path.join(DIR,f))),id=sim.toID;
const family=x=>id(sim.Dex.mod('champions').species.get(x).baseSpecies||x),familySix=s=>s.split('/').map(family);
const overlap=(a,b)=>new Set(a.filter(x=>b.includes(x))).size;
function prior(){
 const {pool,publicSheets}=sources(),tested=new Set(),slugs=new Set(),events=new Set(publicSheets.event_ids);
 const addURL=url=>{if(!url)return;const m=/\/tournament\/([^/]+)\/player\/([^/]+)\/teamlist/.exec(url);if(!m)throw Error('Unrecognized sheet URL');events.add(m[1]);slugs.add(m[2].toLowerCase());};
 for(const f of ['md-tournament-provenance-v1.json','md-tournament-provenance-secondary-v1.json'])for(const r of read(f).rosters){addURL(r.sheet);tested.add(r.roster);}
 for(const e of read('md-elite-panel-v2.json').events){events.add(e.event);if(e.registration){addURL(e.sheet);tested.add(e.registration);}}
 for(const r of read('md-recovery-panel-v1.json').rosters){addURL(r.source);tested.add(r.registration);}
 // Actual v3 manifest stores rows[].species_six, not rosters[] or accepted[].
 const ladder=read('md-ladder-draw-v3.json').rows.filter(x=>x.id);
 if(ladder.length!==4)throw Error('Rated exclusion manifest changed');
 for(const r of ladder)tested.add(r.species_six);
 for(const k of ['fixture','otherPreview'])for(const s of pool[k])tested.add(s);
 return {exact:new Set(Object.values(pool).flatMap(s=>[...s])),families:[...tested].map(familySix),slugs,events};
}
function teamTags(team){
 const has=x=>team.some(m=>family(m.species)===x),item=x=>team.some(m=>id(m.item)===x),move=x=>team.some(m=>m.moves.some(v=>id(v)===x)),ability=x=>team.some(m=>id(m.ability)===x);
 return {...oldTags(team),commander:has('dondozo')&&team.some(m=>family(m.species)==='tatsugiri'&&id(m.ability)==='commander'),
 snow:item('froslassite')||ability('snowwarning')||move('snowscape')};
}
function orders(row){
 const t=row.team,idx=t.map((_,i)=>i),rank=(...checks)=>[...new Set([...checks.flatMap(fn=>idx.filter(i=>fn(t[i]))),...idx])],by=n=>m=>family(m.species)===n;
 const tags=row.tags;
 let lead=idx;
 if(tags.commander)lead=rank(by('dondozo'),by('tatsugiri'));
 else if(tags.snow)lead=rank(m=>id(m.item)==='froslassite'||id(m.ability)==='snowwarning'||m.moves.map(id).includes('snowscape'),m=>id(m.ability)==='slushrush'||m.moves.map(id).includes('blizzard'));
 else if(tags.tailwind)lead=rank(by('whimsicott'),by('regidrago'));
 else if(tags.trickroom)lead=rank(m=>m.moves.map(id).includes('trickroom'),m=>m.moves.map(id).includes('followme')||m.moves.map(id).includes('ragepowder'));
 else if(tags.rain)lead=rank(by('pelipper'),by('archaludon'));
 else if(tags.sand)lead=rank(by('tyranitar'),by('excadrill'));
 const fmt=a=>a.map(i=>i+1).join('');
 return [fmt(lead.slice(0,4)),fmt([lead[4],lead[2],lead[0],lead[5]])];
}
function build(dir){
 const hist=prior(),eligible=[],events=[],stats={},seen=new Set();
 for(const [short,event,title,restriction] of EVENTS){
  if(seen.has(event)||hist.events.has(event))throw Error('Prior or duplicated event');seen.add(event);
  const bytes=fs.readFileSync(path.join(dir,event+'.json')),html=fs.readFileSync(path.join(dir,event+'.details.html')),raw=JSON.parse(bytes);
  const text=html.toString('utf8').normalize('NFKC').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
  const validFormat=/\bM[-/– ]D\b/i.test(text),skip=restriction||(!validFormat?'Missing explicit M-D evidence':null);
  const src={short,event,title,players:raw.length,detail:'https://play.limitlesstcg.com/tournament/'+event+'/details',standings:'https://play.limitlesstcg.com/tournament/'+event+'/standings',source_sha:sha(bytes),details_sha:sha(html),excluded:skip};
  events.push(src);stats[short]={};if(skip)continue;
  const inc=s=>stats[short][s]=(stats[short][s]||0)+1;
  for(const row of raw.filter(r=>r.placing>0&&r.placing<=8)){
   inc('top8');if(!Array.isArray(row.decklist)||row.decklist.length!==6){inc('no_sheet');continue;}
   let team;try{team=row.decklist.map(fill);}catch{inc('incomplete_build');continue;}
   const six=team.map(m=>id(m.species)).sort().join('/'),fam=familySix(six);
   if(hist.exact.has(six)){inc('prior_exact');continue;}
   if(diagnosticNear(fam)||hist.families.some(f=>overlap(fam,f)>=5)){inc('prior_five_family');continue;}
   if(hist.slugs.has(row.player.toLowerCase())){inc('prior_player');continue;}
   if(new sim.TeamValidator(owner.format().id).validateTeam(structuredClone(team))?.length){inc('illegal');continue;}
   inc('eligible');eligible.push({event,short,title,place:row.placing,player:row.player,players:raw.length,six,fam,team,tags:teamTags(team)});
  }
 }
 const order=(a,b)=>a.place-b.place||a.event.localeCompare(b.event)||a.player.localeCompare(b.player);
 eligible.sort(order);const chosen=[],evCount=r=>chosen.filter(v=>v.event===r.event).length;
 const allowed=r=>!chosen.some(v=>v.player.toLowerCase()===r.player.toLowerCase()||overlap(v.fam,r.fam)>=5)&&evCount(r)<2;
 const add=r=>{if(r)chosen.push(r);};
 for(let j=0;j<2;j++)for(const tag of ['commander','snow'])if(chosen.filter(r=>r.tags[tag]).length<=j)add(eligible.find(r=>allowed(r)&&r.tags[tag]&&!chosen.some(v=>v.tags[tag]&&v.event===r.event)));
 while(chosen.length<8){
  const r=eligible.filter(allowed).sort((a,b)=>evCount(a)-evCount(b)||order(a,b))[0];if(!r)break;add(r);
 }
 const rows=chosen.map((r,k)=>({id:'progress-'+(k+1),team:r.team,orders:orders(r)})),meta=chosen.map((r,k)=>({id:rows[k].id,event:r.event,title:r.title,place:r.place,players:r.players,
 source:'https://play.limitlesstcg.com/tournament/'+r.event+'/player/'+r.player+'/teamlist',family:r.fam.sort().join('/'),tags:Object.entries(r.tags).filter(([_,v])=>v).map(([k])=>k),orders:rows[k].orders}));
 const body=Buffer.from(JSON.stringify({schema:1,regs:rows},null,2)+'\n');
 return {body,manifest:{schema:1,format:owner.format().id,source_events:events,eligibility:stats,exclusion:{prior_exact:hist.exact.size,prior_competitive_six:hist.families.length+3,known_prior_slugs:hist.slugs.size,ladder_sixes:4,own_private_incidents_excluded_without_saving_identity:true},registrations:meta,sha256:sha(body)}};
}
if(require.main===module){let [dir,dest]=process.argv.slice(2);if(!dir||!dest)throw Error('Specify cached source directory and new output filename prefix');const {body,manifest}=build(dir);fs.writeFileSync(dest+'.json',JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});fs.writeFileSync(dest+'.json.gz',z.gzipSync(body,{level:9}),{flag:'wx'});console.log(manifest.sha256,manifest.registrations.length);}
module.exports={diagnosticNear,build,familySix,overlap,prior,EVENTS,teamTags,orders};
