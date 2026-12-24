'use strict';
// Actual standalone human menu -> save -> replay. Test opponent selects
// non-damaging Helping Hand + Protect; no state mutation, no outcome simulation.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {runtime,team,run,parse}=require('../../tools/offline_arena.cjs');
test('human Explosion, replacement and actual Revival Blessing survive saved quit and deterministic replay',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kirlia-revive-entry-'));
 try{
  const owner=runtime(),own=team(owner,require('../../src/python/kirlia/resources/md-practice.json').paste);
  own[1]={species:'Metagross',name:'Metagross',ability:'Clear Body',nature:'Adamant',level:50,evs:{atk:32,hp:32,spe:2},moves:['Explosion','Protect','Meteor Mash','Bullet Punch']};
  own[5]={species:'Pawmot',name:'Pawmot',ability:'Volt Absorb',nature:'Jolly',level:50,evs:{atk:32,spe:32,hp:2},moves:['Revival Blessing','Protect','Double Shock','Fake Out']};
  const validated=owner.team(own);assert.ok(validated.valid,validated.problems.join(' '));
  const sheet=path.join(dir,'team.json'),save=path.join(dir,'practice.json');fs.writeFileSync(sheet,JSON.stringify(validated.team));
  let phase='preview',turn=0,menu='';const printed=[],stats={computed:0,fallback:0};
  function print(s){printed.push(s);const match=/^Turn (\d+) \|/.exec(s);if(match){phase='move';turn=Number(match[1]);}
   else if(s.startsWith('Forced replacement'))phase='replacement';else if(s.startsWith('Revival Blessing selection'))phase='revival';if(/^Slot [AB]:/.test(s))menu=s;}
  function option(name){const match=menu.split('\n').map(line=>/^(\d+)\. (.*)$/.exec(line)).find(r=>r&&r[2].startsWith(name));assert.ok(match,`Missing menu option ${name}: ${menu}`);return match[1];}
  async function ask(prompt){if(prompt.startsWith('Choose four'))return '6213';if(phase==='replacement')return option('Switch to Salamence');if(phase==='revival')return option('Revive Metagross');
   assert.equal(phase,'move');if(turn>=3)return 'quit';const slot=/^Slot ([AB]):/.exec(menu)?.[1];assert.ok(slot);if(turn===1)return option(slot==='A'?'Protect [':'Explosion [');if(turn===2)return option(slot==='A'?'Revival Blessing [':'Protect [');throw Error('Unexpected human request');}
  const startModel=async()=>({i:1,stats,close:async()=>{},choose:async(b,_registered,_revision,_start,legal)=>{
   const [a,z]=b.p2.activeRequest.active;const h=a.moves.findIndex(m=>m.id==='helpinghand'),p=z.moves.findIndex(m=>m.id==='protect');assert.ok(h>=0&&p>=0);
   // Helping Hand targets the protecting partner, so neither foe damages the
   // player and the one-Protect automated policy remains enforced.
   const c='move '+(h+1)+' -2, move '+(p+1);assert.ok(legal.includes(c),c+' not in '+legal.join('; '));stats.computed++;return c;
  }});
  const result=await run(parse(['--actor','--team',sheet,'--opponent','trick-room-1','--opponent-bring','1234','--seed','23','--save',save]),{ask,print,startModel});
  assert.equal(result.status,'quit');assert.equal(result.outcome,null);assert.equal(result.replacements,2);
  assert.ok(printed.some(s=>s.startsWith('move:')&&s.includes('Explosion')));
  assert.ok(printed.some(s=>s.includes('Revive Metagross')),'automatic revival action must be visible in the actual menu');
  assert.ok(printed.some(s=>s.startsWith('-heal:')&&s.includes('Metagross')&&s.includes('Revival Blessing')),'native revive event must be visible');
  const bytes=fs.readFileSync(save,'utf8'),record=JSON.parse(bytes);assert.ok(record.steps.some(s=>s.phase[0]==='switch'&&s.commands[0]==='pass, switch 3'));assert.ok(record.steps.some(s=>s.phase[0]==='switch'&&s.commands[0]==='switch 3, pass'));
  assert.match(record.report.transcript_sha256,/^[a-f0-9]{64}$/);
  const replayPrinted=[],replayed=await run(parse(['--replay',save]),{print:s=>replayPrinted.push(s)});assert.deepEqual(replayed,result);
  assert.ok(replayPrinted.some(s=>s.includes('Replay verified against the pinned simulator')));assert.equal(fs.readFileSync(save,'utf8'),bytes);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
