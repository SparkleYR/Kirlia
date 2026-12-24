'use strict';
// Rebuild from byte-pinned public standings. No battle logs, student matches or private inputs.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const panel = require('../shared_slate_holdout/panel.json');
const FORMAT = 'gen9championsvgc2026regmd';
const NATIVE = '362d3972f02ecc7a1cf69de7d4415e37754202df';
const root = path.resolve(__dirname, '../..');
const hash = b=>createHash('sha256').update(b).digest('hex');
const cmp = (a,b)=>a<b?-1:a>b?1:0;
const sorted = o=>Object.fromEntries(Object.entries(o).sort(([a],[b])=>cmp(a,b)));
function verified(file, wanted) {
  const b=fs.readFileSync(file);
  if(hash(b)!==wanted) throw Error('pinned source hash changed: '+path.basename(file));
  return b;
}
function native() {
  const src=path.resolve(process.env.KIRLIA_SIM_ROOT || path.join(root,'out/engine/md/upstream'));
  if(execFileSync('git',['-C',src,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==NATIVE) throw Error('wrong simulator revision');
  const sim=require(path.join(src,'dist/sim'));const dex=sim.Dex.mod('champions');
  if(!dex.formats.get(FORMAT).exists) throw Error('missing M-D format');
  return {dex,validator:sim.TeamValidator.get(FORMAT)};
}
// Registered item/ability/nature/moves come from ONE actual sheet (not a product of marginals).
function readSet(m,dex) {
  if(!m||!m.id||!m.nature||!m.item||!m.ability||!Array.isArray(m.attacks)||m.attacks.length!==4)throw Error('incompleteMon');
  if(['evs','ivs','stats','sp','spread','statPoints'].some(k=>m[k]!=null))throw Error('unexpectedSpreadSchema');
  const s=dex.species.get(m.id),n=dex.natures.get(m.nature),i=dex.items.get(m.item),a=dex.abilities.get(m.ability);
  const moves=m.attacks.map(v=>dex.moves.get(v));if(!s.exists||!n.exists||!i.exists||!a.exists||!moves.every(x=>x.exists)||new Set(moves.map(x=>x.id)).size!==4)throw Error('unrecognizedField');
  const mega=i.megaStone?.[s.name]||null; // never apply one species' stone to another
  if(mega&&!dex.species.get(mega).exists)throw Error('missingMega');
  return {species:s.name,formOnMega:mega,item:i.name,nature:n.name,ability:a.name,moves:moves.map(v=>v.name).sort(cmp),sp:null};
}
function eligible(e) {return e.explicit_md && !e.special_restriction && e.entrants>=16;}
function build(dir) {
  const {dex,validator}=native(), species={},events={};let acceptedTeams=0,topEightTeams=0;
  for(const e of panel.sources.slice().sort((x,y)=>cmp(x.event,y.event))) {
    if(!eligible(e))continue;
    verified(path.join(dir,e.event+'.details.html'),e.details_sha256);
    const rows=JSON.parse(verified(path.join(dir,e.event+'.json'),e.source_sha256));
    if(rows.length!==e.entrants)throw Error('source row count changed');
    const ev=events[e.event]={date:e.date.slice(0,10),title:e.title,organizer:e.organizer,standings:e.standings,details:e.details,api:'https://play.limitlesstcg.com/api/tournaments/'+e.event+'/standings',sha256:e.source_sha256,rulesSha256:e.details_sha256,entries:rows.length,accepted:0,topEight:0,excluded:{}};
    const skip=why=>{ev.excluded[why]=(ev.excluded[why]||0)+1;};
    const seen=new Set();
    for (const row of rows) {
      const played=['wins','losses','ties'].reduce((n,k)=>n+(row.record?.[k]||0),0);
      if(!played){skip('noRecordedMatch');continue;}
      if(seen.has(row.player))throw Error('duplicate registration in event: '+e.event);seen.add(row.player);
      if(!Array.isArray(row.decklist)||row.decklist.length!==6){skip('noPublicSix');continue;}
      let sets;try{sets=row.decklist.map(m=>readSet(m,dex));}catch(err){if(['incompleteMon','unrecognizedField'].includes(err.message)){skip(err.message);continue;}throw err;}
      const team=sets.map(({species,item,ability,nature,moves})=>({species,item,ability,nature,moves:[...moves],evs:{hp:1}}));
      // Native legality uses one generic HP point as a legality witness (native rejects 0 SP as a typo).
      // It never enters the empirical prior; checks sheet fields, not historical investment.
      if(validator.validateTeam(team)){skip('nativeRejectedSheet');continue;}
      ev.accepted++;acceptedTeams++;
      const top=Number.isInteger(row.placing)&&row.placing>=1&&row.placing<=8;if(top){ev.topEight++;topEightTeams++;}
      for(const f of sets) {
        const base=dex.toID(dex.species.get(f.species).baseSpecies),key=JSON.stringify(f);
        const bucket=species[base]??={total:0,topEight:0,sets:new Map()};
        const g=bucket.sets.get(key)||{...f,count:0,topEight:0,events:{}};
        g.count++;if(top){g.topEight++;bucket.topEight++;}g.events[e.event]=(g.events[e.event]||0)+1;
        bucket.total++;bucket.sets.set(key,g);
      }
    }
  }
  for(const b of Object.values(species))b.sets=Array.from(b.sets.values()).sort((a,b)=>b.count-a.count||cmp(JSON.stringify(a),JSON.stringify(b)));
  return {schema:'kirlia.md.observed-sets.v1',asOf:'2026-12-23',format:FORMAT,nativeRevision:NATIVE,population:'Accepted complete public registrations in the 25 unrestricted M-D events of the frozen Limitless event frame. One vote per registration. Not ladder or move-use rates.',acceptedTeams,topEightTeams,events,species:sorted(species)};
}
const encode=x=>JSON.stringify(x)+'\n';
if(require.main===module){
  const [dir,out]=process.argv.slice(2);if(!dir||!out)throw Error('node build_prior.cjs PINNED_SOURCE_CACHE OUTPUT');
  const prior=build(dir);fs.writeFileSync(out,encode(prior));console.log('events',Object.keys(prior.events).length,'teams',prior.acceptedTeams,'top8',prior.topEightTeams,'species families',Object.keys(prior.species).length,'sha256',hash(encode(prior)));
}
module.exports={build,readSet,native,eligible,encode,hash,FORMAT,NATIVE};
