'use strict';
// A test-only historical prior. The production prior is never mutated.
// Config only sees validation roster identities for negative exclusion, no outcomes.
const fs=require('node:fs'),{createHash}=require('node:crypto'),path=require('node:path');
const hash=x=>createHash('sha256').update(x).digest('hex'),id=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
function six(sets){return sets.map(m=>id(m.species)).sort().join('/');}
function whole(sets){return sets.map(m=>[id(m.species),id(m.item),id(m.nature),id(m.ability),...m.moves.map(id).sort()].join('/')).sort().join('|');}
function run(source,dst,panelNames){
 const bytes=fs.readFileSync(path.join(source,'observed-sets.json')),p=JSON.parse(bytes),rt=JSON.parse(fs.readFileSync(path.join(source,'registration-teams.json')));
 if(rt.priorSha256!==hash(bytes)||rt.teams.length!==p.acceptedTeams)throw Error('mismatched registration witness');
 const panels=panelNames.map(f=>Array.isArray(f)?f:JSON.parse(fs.readFileSync(f))),rows=panels.flat(),ban=new Set(rows.map(r=>six(r.team))),prev=new Set();
 const audit=rows.map(r=>({event:r.event,place:r.place,exactTraining:0,sixTraining:0,matchingEvents:{}}));
 const trained=new Set(),cutoff='2026-12-12';
 const n={all:p.acceptedTeams,timeExcluded:0,sixExcludedAfterTimeFilter:0,retained:0},g={...p,asOf:'2026-12-11',population:'TEST ONLY. Earlier tournaments and no six-species overlap with the two VR test panels.',acceptedTeams:0,topEightTeams:0,species:{},events:{}};
 for(const a of rt.teams){
  const e=p.events[a.event],sets=a.sets.map(x=>p.species[x.family].sets[x.index]),key=six(sets),full=whole(sets);
  for(let j=0;j<rows.length;j++){if(six(rows[j].team)!==key)continue;audit[j].sixTraining++;if(whole(rows[j].team)===full){audit[j].exactTraining++;audit[j].matchingEvents[a.event]=(audit[j].matchingEvents[a.event]||0)+1;}}
  if(e.date>=cutoff){n.timeExcluded++;continue;}if(ban.has(key)){n.sixExcludedAfterTimeFilter++;continue;}
  trained.add(key);n.retained++;g.acceptedTeams++;const ev=g.events[a.event]??={...e,accepted:0,topEight:0,excluded:{}};ev.accepted++;
  const top=a.placing>=1&&a.placing<=8;if(top){ev.topEight++;g.topEightTeams++;}
  for(const {family,index} of a.sets){const orig=p.species[family].sets[index],s=g.species[family]??={total:0,topEight:0,sets:[]},q=s.sets[index]??={...orig,count:0,topEight:0,events:{}};s.total++;q.count++;q.events[a.event]=(q.events[a.event]||0)+1;if(top){s.topEight++;q.topEight++;}}
 }
 for(const v of Object.values(g.species))v.sets=v.sets.filter(Boolean).sort((a,b)=>b.count-a.count||JSON.stringify(a).localeCompare(JSON.stringify(b),'en-US'));
 if([...ban].some(s=>trained.has(s))||!n.sixExcludedAfterTimeFilter||n.retained<1)throw Error('purge invariant failed');
 const d=JSON.stringify(g)+'\n';fs.writeFileSync(dst,d);
 const clusters=new Map();rows.forEach((r,i)=>{const k=six(r.team);if(!clusters.has(k))clusters.set(k,String(i));});
 const split=panels[0].length,fullSeen=new Set(panels[0].map(r=>whole(r.team)));return {originalPriorSha256:hash(bytes),purgedPriorSha256:hash(d),cutoffExclusive:cutoff,priorEvents:Object.keys(p.events).length,retainedEvents:Object.keys(g.events).length,teams:n,distinctHeldoutSix:ban.size,acceptedRowComparison:audit,replicationIdenticalBuildToDiscovery:rows.slice(split).map(r=>fullSeen.has(whole(r.team))),identityClusterByRow:rows.map(r=>clusters.get(six(r.team)))};
}
if(require.main===module){const [src,dst,...panels]=process.argv.slice(2);console.log(JSON.stringify(run(src,dst,panels),null,2));}
module.exports={run};
