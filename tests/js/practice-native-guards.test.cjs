'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {parse,run,runtime}=require('../../tools/offline_arena.cjs');
const {arenaLegal}=require('../../tools/recovery_menu.cjs');
test('both seats may use native simultaneous Protect and old saves replay submitted commands',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kirlia-guard-pair-')),file=path.join(dir,'partial.json');
 const owner=runtime();let shown='',asked=0,forced=null;
 try{
  // Trainer leads Heatran + Primarina (both slot 4 Protect). Bot leads
  // Raichu + Toxicroak (Protect in different move slots). Stop after one turn.
  const o=parse(['--actor','--opponent','rain-1','--opponent-bring','4512','--seed','781','--save',file]);
  const result=await run(o,{print:s=>{if(s.startsWith('Slot '))shown=s;},ask:async msg=>{
   if(msg.startsWith('Choose four'))return '4512';if(asked++>=2)return 'quit';
   const m=shown.match(/^\s*(\d+)\. Protect \[/m);assert.ok(m,shown);return m[1];
  },startModel:async()=>({i:1,stats:{computed:1,fallback:0},journal:[{turn:1,generic_fallback:false}],async close(){},async choose(b,teams,n,t,allowed){
   assert.deepEqual(allowed,arenaLegal(owner,b,1));
   const pair=b.p2.activeRequest.active.map(slot=>'move '+(1+slot.moves.findIndex(m=>m.id==='protect'))).join(', ');
   assert.ok(allowed.includes(pair));return forced=pair;
  }})});
  assert.equal(result.status,'quit');
  const saved=JSON.parse(fs.readFileSync(file)),row=saved.steps.find(v=>v.phase[0]==='move');
  assert.ok(forced);assert.match(row.commands[0],/^move 4, move 4$/);assert.equal(row.commands[1],forced);
  assert.deepEqual(saved.practice_constraints,{guard_menu:'native'});
  assert.deepEqual(await run(parse(['--replay',file])),result);
  // This metadata from older saves was descriptive, not instructions for a
  // replay. The stored native commands and expected digest remain decisive.
  saved.practice_constraints={single_protect:{override_count:0,overrides:[]}};
  fs.writeFileSync(file,JSON.stringify(saved));
  assert.deepEqual(await run(parse(['--replay',file])),result);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
