'use strict';
// Subsequent mechanistic repair check using the fixed archived old prefixes.
// Used only to isolate the seven diagnosed Commander alias disagreements;
// not an independent strategic replication.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),assert=require('node:assert/strict'),A=require('../../tools/offline_arena.cjs'),N=require('../meta_ui_next/arena.cjs'),R=require('./actor-raw-alias.cjs'),{menuPub}=require('../../tools/recovery_projection.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{actions,key}=require('../../tools/recovery_actions.cjs');
const owner=A.runtime(),sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function run(dir){
 const results=[];for(const f of fs.readdirSync(dir).filter(x=>/^\d{3}\.json$/.test(x)).sort()){
  const r=JSON.parse(fs.readFileSync(path.join(dir,f))),c=r.c,base=N.fixture(owner,c.index,!!c.garchomp,!!c.commander).teams,teams=c.swap?[...base].reverse():base;
  assert.equal(r.ok,true);const b=new owner.sim.Battle({formatid:A.FORMAT,p1:{name:'One',team:teams[0]},p2:{name:'Two',team:teams[1]},seed:[6221,c.seed,561,Math.imul(c.seed,711)&65535],send(){}});let iRow=0;
  try{for(const s of r.steps){
   assert.deepEqual(b.sides.map(x=>x.requestState||''),s.phase);
   for(let i=0;i<2;i++)if(s.phase[i]==='move'){
    const rec=r.rows[iRow++],publicLines=A.publicLines(b),legal=arenaLegal(owner,b,i),pub=A.board(publicLines);
    assert.equal(sha(publicLines),rec.publicDigest);assert.equal(sha(b.sides[i].activeRequest),rec.ownRequestDigest);assert.equal(rec.seat,i);
    const e=R.rank({owner,b,i,ownTeam:teams[i],publicLines,revision:rec.revision,legal,deadlineMs:3000});
    const cmd=e.chosen||A.ruleCmd(b,i,legal,pub),a=actions(b.sides[i],cmd,menuPub(b.sides[i],pub)),semantic=a?key(a):null;
    results.push({revision:rec.revision,tag:c.tag,old:rec.old,corrected:cmd,sameCommand:cmd===rec.old,sameSemantic:semantic===rec.oldSemantic,computed:e.status==='computed',oldComputed:rec.oldComputed,reason:e.reason,previousSameSemantic:rec.sameSemantic,elapsedMs:e.elapsedMs});
   }
   for(let i=0;i<2;i++)if(s.phase[i])assert.ok(b.choose(b.sides[i].id,s.cmd[i]));
  }assert.equal(iRow,r.rows.length);assert.equal(sha(A.publicLines(b)),r.hash);}finally{b.destroy();}
 }console.log(JSON.stringify({scope:'same archived old prefixes; mechanical raw native alias preservation only',rows:results}));
}
if(require.main===module)run(process.argv[2]);
