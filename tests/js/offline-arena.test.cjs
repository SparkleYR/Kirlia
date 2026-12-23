'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {parse,ratedTeam,publicLines,board,validateReplay}=require('../../tools/offline_arena.cjs');
const cwd=path.resolve(__dirname,'../..'),script='tools/offline_arena.cjs';
function call(args,options={}){
 const r=spawnSync(process.execPath,[script,...args],{cwd,encoding:'utf8',input:'',timeout:100000,maxBuffer:1024*1024,...options});
 assert.ifError(r.error);return r;
}
test('rejects malformed/contradictory options and invalid replay headers',()=>{
 for(const a of [['--seed','-1'],['--seed','99999'],['--seed','1.2'],['--opponent','bogus'],['--team'],['--live'],['--save','x','--save','x'],['--replay','x','--self-play'],['--lean'],['--models','x']])
  assert.throws(()=>parse(a));
 assert.equal(parse(['--seed','0']).seed,0);assert.equal(parse(['--opponent','rated-4']).opponent,'rated-4');assert.throws(()=>ratedTeam('rated-1',Buffer.from('{}')),/checksum/);
 assert.throws(()=>validateReplay({version:1}));assert.equal(call(['--list']).status,0);
});
test('spectator channel excludes split secrets and reflects public forms, swaps and HP',()=>{
 const lines=publicLines({log:['|poke|p2|Heatran, L50|','|split|p2','|switch|p2a: Harry|Heatran, L50|13/175','|switch|p2a: Harry|Heatran, L50|8/100','|switch|p2b: Bob|Salamence, L50|61/100','|detailschange|p2b: Bob|Salamence-Mega, L50','|swap|p2b: Bob|0','|-sethp|p2a: Bob|20/100|p2b: Harry|20/100']});
 assert.ok(!lines.join('\n').includes('13/175'));
 const state=board(lines);assert.deepEqual(state.six.p2,['Heatran']);
 assert.deepEqual(state.active.p2a,{species:'Salamence-Mega',hp:'20/100'});
 assert.deepEqual(state.active.p2b,{species:'Heatran',hp:'20/100'});
});
test('complete local self-play, stable replay, no external transport, no hidden opponent registration in save',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kirlia-arena-'));
 try{
  const replay=path.join(tmp,'game.json'),guard=path.join(tmp,'no-network.cjs');
  fs.writeFileSync(guard,`const deny=()=>{throw Error('external network access not allowed')};require('node:net').Socket.prototype.connect=deny;require('node:net').Server.prototype.listen=deny;global.fetch=deny;`);
  const r=spawnSync(process.execPath,['-r',guard,script,'--self-play','--opponent','trick-room-1','--seed','223','--save',replay],{cwd,encoding:'utf8',timeout:100000});assert.ifError(r.error);assert.equal(r.status,0,r.stderr);
  const record=JSON.parse(fs.readFileSync(replay));assert.equal(record.report.status,'complete');assert.ok(record.report.replacements>0);assert.equal(record.steps[0].phase[0],'teampreview');assert.equal(record.team.length,6);assert.equal(record.opponent_team,undefined);
  const again=call(['--replay',replay]);assert.equal(again.status,0,again.stderr);assert.match(again.stdout,/Replay verified/);
  assert.equal(call(['--self-play','--save',replay]).status,1);
  const broken={...record,report:{...record.report,transcript_sha256:'wrong'}};fs.writeFileSync(replay,JSON.stringify(broken));
  assert.match(call(['--replay',replay]).stderr,/did not reproduce/);
  record.steps[0].commands[0]='team 1111';fs.writeFileSync(replay,JSON.stringify(record));assert.match(call(['--replay',replay]).stderr,/illegal/);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
test('interactive stdin handles malformed choices, manual replacements, own paste, EOF and quit',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kirlia-human-'));
 try{
  const paste=path.join(tmp,'team.txt'),save=path.join(tmp,'quit.json');
  fs.writeFileSync(paste,'\ufeff'+require('../../src/python/kirlia/resources/md-practice.json').paste);
  const a=call(['--team',paste,'--save',save],{input:'1111\n1234\n999\nquit\n'});
  assert.equal(a.status,0,a.stderr);assert.match(a.stdout,/four distinct registration numbers/);assert.match(a.stdout,/Choose a displayed number/);assert.match(a.stdout,/Postgame: quit/);
  assert.equal(call(['--replay',save]).status,0);assert.match(call([]).stdout,/Postgame: quit/);
  const full=call(['--team',paste,'--seed','223','--opponent','trick-room-1'],{input:'1234\n'+'1\n'.repeat(150)});
  assert.equal(full.status,0,full.stderr);assert.match(full.stdout,/Forced replacement/);assert.match(full.stdout,/Postgame: (win|loss|draw)/);
  fs.writeFileSync(paste,'Pikachu');assert.match(call(['--team',paste]).stderr,/legal M-D registration of six/);
  assert.match(call(['--lean','--database',paste,'--models',tmp]).stderr,/verified local model manifest/);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
