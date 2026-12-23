'use strict';
// Offline public tournament panel: selection is frozen before any battle outcomes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const {fill,sources}=require('./tournament_panel.cjs'),{owner,sim}=require('./strategy_eval.cjs');
const ROOT=path.resolve(__dirname,'..'),fixtures=path.join(ROOT,'tests/fixtures/competitive'),fmt=owner.format().id;
const events=[
 ['donuts','6b16261613afd1a674545d12','Donuts Grand Championship Qualifier #2'],
 ['bean','6b22d8e2d3a8bbad6366b340','Beaniest of the Beans'],
 ['rookidee','6ac16eeb245696afb351590c','RookideeVGC Qualifier'],
 ['collective','6b180e3113afd1a674546bc6','Champions Collective #22'],
 ['pokepal','6b18330913afd1a674546c7e','Pokepal Smackdown #166'],
 ['indigo','6b0f1e53ada8eea1c94d6fbf','VGCJer Indigo Open 3'],
 ['amyverse','6b20c3070b0fde77631de8ba','Amyverse Arena #24']
];
const id=sim.toID,sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=f=>JSON.parse(fs.readFileSync(f));
function tags(t){
 const s=t.map(x=>id(x.species)),has=x=>s.includes(x),m=x=>t.some(v=>v.moves.map(id).includes(x)),a=x=>t.some(v=>id(v.ability)===x);
 return {rain:has('pelipper')&&has('archaludon'),sun:has('charizard')&&has('venusaur')&&a('chlorophyll'),
 snow:(has('froslass')||has('ninetalesalola'))&& (has('regice')||m('auroraveil')||a('slushrush')),
 commander:has('dondozo')&&has('tatsugiri'),trickroom:m('trickroom')&&(has('farigiraf')||has('indeedeef')||has('camerupt')),
 tailwind:has('whimsicott')&&has('regidrago'),screens:m('reflect')&&m('lightscreen'),
 sand:has('tyranitar')&&has('excadrill'),redirection:m('followme')||m('ragepowder'),
 priority:t.filter(v=>v.moves.map(id).some(x=>['fakeout','grassyglide','aquajet','suckerpunch','extremespeed','bulletpunch','machpunch','iceshard'].includes(x))).length>=2,
 setup:m('swordsdance')||m('nastyplot')||m('calmmind')||m('dragondance')||m('bulkup')||m('quiverdance'),
 defense:(m('healbell')||m('lifedew')||m('recover')||m('roost')||m('strengthsap')||m('pollenpuff'))&&(m('partingshot')||m('uturn')||m('flipturn')||m('voltswitch'))};
}
const core=['rain','sun','snow','commander','trickroom','tailwind','screens','sand','redirection','priority','setup','defense'];
function lead(t,tag){
 const s=t.map(v=>id(v.species)),m=(v,x)=>v.moves.map(id).includes(x),preferred={rain:['pelipper','archaludon'],sun:['charizard','venusaur'],
 snow:['froslass','ninetalesalola','regice'],commander:['dondozo','tatsugiri'],trickroom:['farigiraf','indeedeef','camerupt','primarina'],
 tailwind:['whimsicott','regidrago'],screens:['grimmsnarl','gardevoir','raichu'],sand:['tyranitar','excadrill'],
 redirection:['indeedeef','maushold','sinistcha','amoonguss'],priority:['incineroar','rillaboom','raichu','sneasler'],
 setup:['gholdengo','salamence','cobalion'],defense:['sinistcha','incineroar','basculegion']}[tag]||[];
 const first=preferred.map(x=>s.indexOf(x)).filter(x=>x>=0);
 if(tag==='snow')first.push(...t.map((v,i)=>m(v,'auroraveil')?i:-1).filter(i=>i>=0));
 if(tag==='screens')first.unshift(...t.map((v,i)=>m(v,'reflect')&&m(v,'lightscreen')?i:-1).filter(i=>i>=0));
 if(tag==='redirection')first.unshift(...t.map((v,i)=>m(v,'followme')||m(v,'ragepowder')?i:-1).filter(i=>i>=0));
 if(tag==='setup')first.unshift(...t.map((v,i)=>v.moves.map(id).some(x=>['swordsdance','nastyplot','calmmind','dragondance','bulkup','quiverdance'].includes(x))?i:-1).filter(i=>i>=0));
 const order=[...new Set([...first,...s.map((_,i)=>i)])];return order.map(i=>t[i]);
}
function build(dir){
 const prior=sources(),pool=prior.pool,old=[];
 for(const f of ['md-tournament-provenance-v1.json','md-tournament-provenance-secondary-v1.json'])for(const r of read(path.join(fixtures,f)).rosters)old.push(r.roster);
 for(const r of read(path.join(fixtures,'md-elite-panel-v2.json')).events)if(r.registration)old.push(r.registration);
 const ladder=read(path.join(fixtures,'md-ladder-draw-v3.json'));for(const r of ladder.rosters||ladder.accepted||[])if(typeof r.registration==='string')old.push(r.registration);
 const src=[],rows=[],candidates=[],chosen=[],used=new Set();
 for(const [name,event,title] of events){
  const file=path.join(dir,event+'.json'),raw=fs.readFileSync(file),a=JSON.parse(raw),details=fs.readFileSync(path.join(dir,event+'.details.html'));
  if(prior.publicSheets.event_ids.includes(event))throw Error('event used in frozen public set prior');
  // Written organizer rules (rather than a potentially stale site format dropdown).
  if(!/M-D/i.test(details.toString()))throw Error('No M-D organizer evidence '+event);
  src.push({name,event,title,entrants:a.length,source_sha256:sha(raw),details_sha256:sha(details),details:'https://play.limitlesstcg.com/tournament/'+event+'/details'});
  for(const r of a.filter(v=>v.placing>0&&v.placing<=32&&v.decklist?.length===6)){
   let team;try{team=r.decklist.map(fill);}catch(_){continue;}
   const sp=team.map(v=>id(v.species)).sort(),key=sp.join('/');
   if(Object.values(pool).some(p=>p.has(key))||old.some(p=>p.split('/').filter(x=>sp.includes(x)).length>=5))continue;
   if(new sim.TeamValidator(fmt).validateTeam(structuredClone(team))?.length)continue;
   candidates.push({name,event,player:r.player,place:r.placing,entrants:a.length,key,team,tags:tags(team)});
  }
 }
 const eligible=candidates.sort((a,b)=>a.place-b.place||a.event.localeCompare(b.event)||a.player.localeCompare(b.player));
 const disjoint=r=>!used.has(r.player)&&!chosen.some(v=>r.key.split('/').filter(s=>v.key.split('/').includes(s)).length>=5);
 function add(r,label,tag){chosen.push(r);used.add(r.player);const team=tag==='top'?r.team:lead(r.team,tag),orders=tag==='top'?['1234','3456']:['1234','1256'];rows.push({id:label,lead:orders[0],team});
   return {id:label,event:r.event,place:r.place,entrants:r.entrants,source:'https://play.limitlesstcg.com/tournament/'+r.event+'/player/'+r.player+'/teamlist',registration:r.key,primary:tag,tags:Object.keys(r.tags).filter(k=>r.tags[k]),orders};}
 const meta=[];
 for(const [j,[name]] of events.slice(0,6).entries()){const r=eligible.find(r=>r.name===name&&disjoint(r));if(!r)throw Error('Missing top event '+name);meta.push(add(r,'recovery-top-'+(j+1),'top'));}
 for(const tag of core){const r=eligible.find(r=>r.tags[tag]&&disjoint(r));if(!r)throw Error('Missing archetype '+tag);meta.push(add(r,'recovery-'+tag,tag));}
 const panel={schema:1,format:fmt,rosters:rows},raw=Buffer.from(JSON.stringify(panel,null,2)+'\n');
 return {raw,meta:{schema:1,sha256:sha(raw),selection:'Six distinct organizers, highest eligible placing, then designated archetype by final place, event and slug; no outcomes; public fields preserved, 32/32/2 points imputed; exclude exact prior and >=5 species overlap with evaluated public sixes and panel; distinct slugs',events:src,eligible:eligible.length,rosters:meta,tags:Object.fromEntries(core.map(tag=>[tag,meta.filter(r=>r.tags.includes(tag)).length]))}};
}
if(require.main===module){
 const result=build(path.join(ROOT,'out/recovery-sources'));
 const f=path.join(fixtures,'md-recovery-panel-v1');
 fs.writeFileSync(f+'.json',JSON.stringify(result.meta,null,2)+'\n',{flag:'wx'});fs.writeFileSync(f+'.json.gz',zlib.gzipSync(result.raw,{level:9}),{flag:'wx'});
 console.log(result.meta.sha256,result.meta.rosters.length,result.meta.tags);
}
module.exports={build,tags,events,core};
