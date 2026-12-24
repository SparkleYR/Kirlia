'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {singleProtectMenu}=require('../../tools/practice_one_protect.cjs');
const {parse,run,runtime}=require('../../tools/offline_arena.cjs');
const {arenaLegal}=require('../../tools/recovery_menu.cjs');
function request(a,b){return {active:[a,b].map(moves=>({moves:moves.map(id=>({id}))}))};}
test('only direct personal guards conflict across two slots on the same turn',()=>{
 const legal=['move 1 mega, move 2','move 2 1, move 2','move 1 mega, move 1','switch 3, move 2','move 1, pass','pass, move 2'];
 for(const id of ['protect','detect','banefulbunker','burningbulwark','kingsshield','spikyshield','silktrap','obstruct','maxguard']){
  const req=request([id,'tackle'],['wideguard','protect']);
  assert.deepEqual(singleProtectMenu(req,legal),legal.slice(1));
  assert.deepEqual(singleProtectMenu(req,legal),legal.slice(1)); // no cross-turn memory
  assert.equal(legal.length,6);
 }
 for(const id of ['wideguard','quickguard','endure','substitute','followme']){
  assert.equal(singleProtectMenu(request(['protect'],[id]),['move 1, move 1']).length,1);
 }
 assert.throws(()=>singleProtectMenu(request(['detect'],['protect']),['move 1, move 1']),/no automated action submitted/);
});
test('actual arena rejects model double guards but accepts the same native pair from a human and in replay',async()=>{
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
   const raw=arenaLegal(owner,b,1),forbidden=raw.filter(c=>!allowed.includes(c));assert.ok(forbidden.length);
   forced=forbidden[0];assert.deepEqual(allowed,singleProtectMenu(b.p2.activeRequest,raw));
   return forced; // simulate a legacy controller that ignores the policy menu
  }})});
  assert.equal(result.status,'quit');
  const saved=JSON.parse(fs.readFileSync(file)),row=saved.steps.find(v=>v.phase[0]==='move');
  assert.ok(forced);assert.match(row.commands[0],/^move 4, move 4$/);assert.notEqual(row.commands[1],forced);
  assert.deepEqual(saved.practice_constraints.single_protect,{override_count:1,overrides:[{
   turn:1,revision:saved.steps.indexOf(row),seat:'p2',proposed:forced,submitted:row.commands[1]
  }]});
  assert.equal(saved.offline_policy.decisions[0].generic_fallback,false); // not a deadline failure
  assert.deepEqual(await run(parse(['--replay',file])),result);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
