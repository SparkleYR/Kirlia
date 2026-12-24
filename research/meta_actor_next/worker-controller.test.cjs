'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),{EventEmitter}=require('node:events');
const U=require('../meta_ui_next/runtime.cjs'),N=require('../meta_ui_next/arena.cjs'),S=require('../meta_ui_next/scripted.cjs'),{boardState,policyBoard}=require('../meta_ui_next/annotations.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),R=require('./actor-visible-request.cjs'),{Controller}=require('./worker-controller.cjs');
const {menu,ownRequest}=require('../meta_ui_next/request-boundary/raw-menu.cjs');
const o=U.runtime(),archive=Object.values(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'evidence/fireboost-first-attempts.json.gz')))));
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function make(c,teams){const rows=teams.map((team,i)=>({name:i?'Opponent':'Focal',team:structuredClone(team)}));if(c.swap)rows.reverse();return new o.sim.Battle({formatid:U.FORMAT,p1:rows[0],p2:rows[1],seed:[1093,c.seed,541,Math.imul(c.seed,1719)&65535],send(){}});}
function input(b,i,own,budgetMs=3000){
 const lines=U.publicLines(b),legal=menu(ownRequest(b.sides[i].activeRequest,i)),{pub,swallowed}=boardState(o,lines,own,i),fallback=S.choose(b,i,legal,policyBoard(pub,swallowed));
 return {owner:o,b,i,ownTeam:own,publicLines:lines,legal,fallback,budgetMs};
}
test('worker actual 7aa slate matches independently qualified direct frozen raw actor on both seats, Fire Boost and Commander prefixes',async t=>{
 const selected=[];
 for(const swap of [false,true]){
  selected.push(archive.find(r=>r.ok&&r.c.arm==='hydrated_actor'&&r.c.swap===swap&&r.decisions.some(x=>x.boostProofs?.length)));
  selected.push(archive.find(r=>r.ok&&r.c.arm==='hydrated_actor'&&r.c.swap===swap&&r.c.commander));
 }
 assert.ok(selected.every(Boolean));const con=new Controller();let n=0,boost=0,lat=[];
 try{
  for(const r of selected){
   const c=r.c,teams=N.fixture(o,c.index,!!c.garchomp,!!c.commander).teams,b=make(c,teams),i=c.swap?1:0;
   try{
    for(const step of r.steps){
     assert.deepEqual(b.sides.map(s=>s.requestState||''),step.phase);
     if(step.phase[i]==='move'){
      const q=input(b,i,teams[0]),before=JSON.stringify(b.toJSON()),d=R.rank({...q,revision:n+1,deadlineMs:3000}),a=await con.choose(q);
      assert.equal(a.status,d.status,JSON.stringify(a));assert.equal(a.choice,d.chosen||q.fallback,JSON.stringify({a,d}));assert.equal(JSON.stringify(b.toJSON()),before);
      n++;boost+=a.boostProofs?.length?1:0;lat.push(a.elapsedMs);assert.ok(a.elapsedMs<3000);
     }
     for(let j=0;j<2;j++)if(step.phase[j])assert.ok(b.choose(b.sides[j].id,step.cmd[j]));
    }
    assert.ok(b.ended);assert.equal(sha(U.publicLines(b)),r.hash);
   }finally{b.destroy();}
  }
 }finally{await con.close();}
 assert.ok(n>=12);assert.ok(boost>0);t.diagnostic('worker/direct exact '+n+'/'+n+', witnessed boost prefixes '+boost+', max end-to-end '+Math.round(Math.max(...lat))+'ms');
});
function opening(teams){const c={seed:43071,swap:false},b=make(c,teams);assert.ok(b.choose('p1','team 4516'));assert.ok(b.choose('p2','team 6125'));return b;}
test('corrected worker uses identical public/own input and output under actual hidden Garchomp item counterfactual',async()=>{
 const base=N.fixture(o,4,true,false).teams,alt=structuredClone(base);alt[1][5].item='Choice Scarf';assert.ok(o.team(alt[1]).valid);
 const b1=opening(base),b2=opening(alt),con=new Controller();
 try{const a=input(b1,0,base[0]),b=input(b2,0,base[0]);assert.deepEqual(a.publicLines,b.publicLines);assert.deepEqual(b1.p1.activeRequest,b2.p1.activeRequest);
 const x=await con.choose(a),y=await con.choose(b);assert.equal(x.status,'computed');assert.equal(y.status,'computed');assert.equal(x.choice,y.choice);}
 finally{b1.destroy();b2.destroy();await con.close();}
});
test('tiny worker timeout returns stock fallback without waiting for stalled teardown; old replies cannot alter a newer request',async()=>{
 const base=N.fixture(o,4,true,false).teams,b=opening(base),sent=[],w=new EventEmitter();let terminated=false;
 w.postMessage=q=>sent.push(q);w.terminate=()=>{terminated=true;return new Promise(()=>{});};
 const con=new Controller({worker:()=>w});
 try{
 const q=input(b,0,base[0],80),a=await con.choose(q);assert.equal(a.choice,q.fallback);assert.equal(a.status,'fallback');assert.ok(['watchdog','deadline'].includes(a.reason));assert.equal(sent.length,1);
 assert.deepEqual(Object.keys(sent[0]).sort(),['deadlineAt','nativeRevision','ownTeam','publicLines','revision','sample','seat']);assert.deepEqual(Object.keys(sent[0].sample).sort(),['ledger','scenario']);
 const next=await con.choose(q);assert.equal(next.choice,q.fallback);assert.equal(next.reason,'previous worker retirement');assert.ok(next.revision>a.revision);assert.ok(terminated);
 w.emit('message',{revision:a.revision,nativeRevision:U.PIN,ok:true,slate:[[{kind:'move',actor:'anything'}]]});
 assert.equal(con.job,null);assert.ok(!con.worker);
 }finally{b.destroy();/* fake intentionally never resolves terminate; no real worker remains */ }
});
