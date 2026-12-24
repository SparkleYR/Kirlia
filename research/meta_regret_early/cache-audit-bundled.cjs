'use strict';
// PORTABLE LOCAL-DEPENDENCY RE-DERIVATION: archived original harness remains exact.

// No policy query or terminal label: exactly measure duplicate opportunity
// from full own-public keys, not guessed equivalence or actual hidden sets.
const fs=require('node:fs'),assert=require('node:assert/strict'),F=require('./retained-worlds-bundled.cjs'),C=require('./public-reply-cache.cjs'),{ownRequest}=require('../meta_independent_next/raw-menu.cjs'),S=require('../meta_ui_next/scripted.cjs'),{boardState}=require('../meta_ui_next/annotations.cjs'),p=require('./team-exports.json');
function main(){
 const {owner,lines}=F.native(),support=F.supportModel(owner.sim.Dex.mod('champions')),rows=[],all=new Set();let opportunities=0,within=0,cross=0;
 for(const c of F.planned){
  const g=p.groups.find(g=>g.id===c.id),teams=g.teams.map(t=>t.variants[c.variant].team),b=F.battle(owner,teams,F.seedVector(c.seed)),retained=[];
  try{
   const intro=lines(b),orders=b.sides.map((s,i)=>S.preview(b,i,boardState(owner,intro,teams[i],i).pub));
   for(let i=0;i<2;i++)assert.ok(b.choose(b.sides[i].id,orders[i]));
   const frame=F.declass(owner,lines,b,teams[c.seat],c.seat,orders[c.seat]),s=F.sourceWorlds({owner,lines},frame,support,Infinity,r=>retained.push(r));
   const keys=[];
   for(const policy of ['actor','independent-nominations'])keys.push({policy,source:'focal',key:C.key({policy,seat:c.seat,turn:1,revision:1,publicPrefix:frame.publicLines,ownRegistration:frame.ownRegistration,ownRequest:frame.ownRequest})});
   if(s.nativeIdentities===s.expected)for(const w of retained)for(const policy of ['actor','independent']){
    const seat=1-c.seat;keys.push({policy,source:w.key+'/'+w.round,key:C.key({policy,seat,turn:1,revision:1,publicPrefix:lines(w.root),ownRegistration:w.teams[seat],ownRequest:ownRequest(w.root.sides[seat].activeRequest,seat)})});
   }
   const used=new Set(),crossBefore=new Set(all);
   let localHits=0,crossHits=0;for(const row of keys){opportunities++;if(used.has(row.key)){localHits++;within++;}else if(crossBefore.has(row.key)){crossHits++;cross++;}used.add(row.key);all.add(row.key);}
   rows.push({c,exactWorlds:retained.length,full:s.nativeIdentities===s.expected,keys:keys.map(r=>({policy:r.policy,source:r.source,sha:C.hash(r.key)})),within:localHits,cross:crossHits});
  }finally{for(const w of retained)w.root.destroy();b.destroy();}
 }
 console.log(JSON.stringify({contexts:rows.length,opportunities,withinDecisionDuplicates:within,crossContextDuplicatesDiagnostic:cross,distinctGlobal:all.size,scope:'exact action key-only audit; no policy execution, cache benefit claim or terminal outcome. Cross-context reuse is NOT practical per-turn speed evidence.',rows},null,2));
}
if(require.main===module)main();
