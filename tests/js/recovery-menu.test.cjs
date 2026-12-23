'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {runtime,team,publicLines,board,human,run,parse,FORMAT}=require('../../tools/offline_arena.cjs');
const {arenaLegal,hasRevivalRequest,describeSwitch,describeTarget}=require('../../tools/recovery_menu.cjs');
const fixtures=require('../fixtures/competitive/md-clock-holdout-v1.json').rosters;
const owner=runtime(),base=team(owner,require('../../src/python/kirlia/resources/md-practice.json').paste);
function step(b,commands){const pending=b.sides.map(s=>!!s.requestState);for(let i=0;i<2;i++)if(pending[i])assert.ok(b.choose(b.sides[i].id,commands[i]),b.sides[i].choice.error);}
function battle(own=base,foe=base,orders=['1245','1245']){
 const b=new owner.sim.Battle({formatid:FORMAT,seed:[525,23,733,9637],send(){},p1:{name:'Trainer',team:structuredClone(own)},p2:{name:'Kirlia',team:structuredClone(foe)}});
 step(b,orders.map(x=>'team '+x));return b;
}
function move(b,i,slot,id,loc){const k=b.sides[i].activeRequest.active[slot].moves.findIndex(m=>m.id===id);assert.ok(k>=0,id);return 'move '+(k+1)+(loc?' '+loc:'');}
// Controlled fixture setup only; no external battle, native faint resolution.
function ko(b,...members){for(const m of members)m.faint();b.resolveFaints();}
function force(b){b.checkFainted();b.makeRequest('switch');}
async function menu(b,choices,answers){const messages=[];const selected=await human(b,0,choices,board(publicLines(b)),async p=>{messages.push(p);return answers.shift()??null;},s=>messages.push(s));return {selected,messages};}
test('native Revival Blessing requests a fainted teammate and resolves a real half-HP revival',async()=>{
 const own=structuredClone(base);
 own[5]={species:'Pawmot',name:'Pawmot',ability:'Volt Absorb',nature:'Jolly',level:50,evs:{atk:32,spe:32,hp:2},moves:['Revival Blessing','Protect','Double Shock','Fake Out']};
 const validated=owner.team(own);assert.ok(validated.valid,validated.problems.join(' '));
 const b=battle(validated.team,base,['6134','1452']);
 try{
  ko(b,b.p1.pokemon[2]);b.makeRequest('move');
  step(b,[move(b,0,0,'revivalblessing')+', '+move(b,0,1,'protect'),move(b,1,0,'protect')+', '+move(b,1,1,'protect')]);
  assert.deepEqual(b.p1.activeRequest.forceSwitch,[true,false]);assert.ok(hasRevivalRequest(b.p1));
  assert.ok(publicLines(b).some(l=>l.includes('|Revival Blessing|')));
  const unchanged=JSON.stringify(b.toJSON());assert.deepEqual(arenaLegal(owner,b,0),['switch 3, pass']);
  assert.equal(JSON.stringify(b.toJSON()),unchanged);assert.match(describeSwitch(b.p1,0,'3'),/^Revive Rillaboom/);
  const choice=await menu(b,arenaLegal(owner,b,0),[]);assert.equal(choice.selected,'switch 3, pass');
  step(b,[choice.selected,null]);const revived=b.p1.pokemon.find(p=>p.species.id==='rillaboom');
  assert.ok(revived&&!revived.fainted&&revived.hp>0);assert.equal(revived.hp,Math.floor(revived.maxhp/2));assert.equal(b.p1.active[0].species.id,'pawmot');
 }finally{b.destroy();}
});
test('two-slot forced replacements exclude duplicate reserves and correctly place a single reserve',async()=>{
 for(const one of [false,true]){const b=battle();try{
  if(one)ko(b,b.p1.pokemon[3]);ko(b,...b.p1.active);force(b);assert.deepEqual(b.p1.activeRequest.forceSwitch,[true,true]);
  const l=arenaLegal(owner,b,0);assert.deepEqual(l,one?['switch 3, pass','pass, switch 3']:['switch 3, switch 4','switch 4, switch 3']);
  const {selected,messages}=await menu(b,l,['2']);assert.equal(selected,one?'pass, switch 3':'switch 4, switch 3');
  assert.equal(messages.filter(s=>s.startsWith('Enter number')).length,1);const p=owner.clone(b);try{assert.ok(p.p1.choose(selected));assert.ok(p.p1.isChoiceDone());}finally{p.destroy();}
 }finally{b.destroy();}}
});
test('actual Parting Shot pivot forces a single slot and passes its partner',async()=>{
 const b=battle(base,base,['2154','1452']);try{
  step(b,[move(b,0,0,'partingshot',1)+', '+move(b,0,1,'protect'),move(b,1,0,'tailwind')+', '+move(b,1,1,'earthpower',2)]);
  assert.deepEqual(b.p1.activeRequest.forceSwitch,[true,false]);assert.equal(hasRevivalRequest(b.p1),false);
  const l=arenaLegal(owner,b,0);assert.deepEqual(l,['switch 3, pass','switch 4, pass']);const {selected}=await menu(b,l,['2']);assert.equal(selected,'switch 4, pass');
  const p=owner.clone(b);try{assert.ok(p.p1.choose(selected));assert.ok(p.p1.isChoiceDone());}finally{p.destroy();}
 }finally{b.destroy();}
});
test('native-legal fainted target remains selectable and labelled, native retargets to living enemy',()=>{
 const b=battle();try{
  ko(b,b.p2.pokemon[2],b.p2.pokemon[3],b.p2.active[1]);b.makeRequest('move');const a=move(b,0,0,'dracometeor',2),l=arenaLegal(owner,b,0),pub=board(publicLines(b));
  assert.ok(l.some(c=>c.startsWith(a+', ')));assert.equal(pub.active.p2b.hp,'0 fnt');assert.match(describeTarget(pub,'p2b',false),/foe B Incineroar.*fainted.*may retarget or fail/);
  assert.match(describeTarget({active:{}},'p2b',false),/empty.*may retarget or fail/);assert.equal(b.getTarget(b.p1.active[0],b.dex.moves.get('dracometeor'),2).species.id,'salamence');
 }finally{b.destroy();}
});
test('human back resets slot filter and targeting same enemy with both attacks remains legal',async()=>{
 const b=battle();try{
  const l=arenaLegal(owner,b,0),first=[...new Set(l.map(c=>c.split(', ')[0]))],a=move(b,0,0,'dracometeor',1),d=move(b,0,1,'fakeout',1),expected=a+', '+d;
  assert.ok(l.includes(expected));const second=[...new Set(l.filter(c=>c.split(', ')[0]===a).map(c=>c.split(', ')[1]))],state=JSON.stringify(b.toJSON());
  const {selected,messages}=await menu(b,l,['1','back',String(first.indexOf(a)+1),String(second.indexOf(d)+1)]);assert.equal(selected,expected);
  assert.equal(messages.filter(x=>x.startsWith('Slot A')).length,2);assert.equal(JSON.stringify(b.toJSON()),state);
 }finally{b.destroy();}
});
test('Commander own swallowed slot mandates pass and auto-fills a real native menu',async()=>{
 const row=fixtures.find(x=>x.id.startsWith('commander-clock'));assert.ok(row);const t=team(owner,row.team),lead=t.map((m,i)=>['dondozo','tatsugiri','tatsugiridroopy','tatsugiristretchy'].includes(owner.sim.toID(m.species))?i+1:null).filter(Boolean);
 assert.equal(lead.length,2);if(owner.sim.toID(t[lead[0]-1].species)!=='dondozo')lead.reverse();const order=lead.concat([1,2,3,4,5,6].filter(i=>!lead.includes(i)).slice(0,2)).join('');
 const b=battle(t,base,[order,'1245']);try{assert.ok(b.p1.active[1].volatiles.commanding);const l=arenaLegal(owner,b,0);assert.ok(l.length>1&&l.every(c=>c.endsWith(', pass')));
  const {selected,messages}=await menu(b,l,['1']);assert.ok(l.includes(selected)&&selected.endsWith(', pass'));assert.equal(messages.filter(s=>s.startsWith('Slot B')).length,0);
 }finally{b.destroy();}
});
test('actual replay path rejects truncated complete record, corrupted phase and truncated JSON without modifying bytes',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kirlia-replay-edge-'));try{
  const opp=fixtures.find(x=>x.id==='rain-1'),foe=team(owner,opp.team),raw={version:'kirlia-offline-match-1',format:FORMAT,seed:23,revision:owner.runtime.revision,opponent:opp.id,opponent_hash:crypto.createHash('sha256').update(JSON.stringify(foe)).digest('hex'),team:base,steps:[{phase:['teampreview','teampreview'],commands:['team 1234','team 1234']}],report:{status:'complete'}};
  const file=path.join(dir,'partial.json');for(const [r,error] of [[raw,/ends before terminal result/],[{...raw,steps:[{phase:['switch','teampreview'],commands:['team 1234','team 1234']}]},/phase mismatch/]]){const before=JSON.stringify(r);fs.writeFileSync(file,before);await assert.rejects(run(parse(['--replay',file])),error);assert.equal(fs.readFileSync(file,'utf8'),before);}
  fs.writeFileSync(file,'{"version":');await assert.rejects(run(parse(['--replay',file])),SyntaxError);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
