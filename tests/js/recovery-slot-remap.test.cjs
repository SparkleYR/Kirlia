'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {owner}=require('../../tools/strategy_eval.cjs'),{createPosition}=require('../../src/python/kirlia/simulator/live-model.cjs');
const {plan,remapRow,inverseRow,wrap,projectionMatches}=require('../../tools/recovery_slot_remap.cjs');
const {runPolicy}=require('../../tools/recovery_actor_policy.cjs');
const {key}=require('../../tools/recovery_actions.cjs');
const row=(species,ability,moves)=>({species,ability,moves,evs:{hp:32,spa:32,spe:2},nature:'Serious',item:''});
const inc=row('incineroar','intimidate',['protect']),pri=row('primarina','liquidvoice',['hypervoice','moonblast','haze','protect']),whim=row('whimsicott','prankster',['moonblast','protect']),star=row('staraptor','intimidate',['protect']);
const ledger={turn:4,field:{},sides:{own:{},opponent:{}},pokemon:{own:{incineroar:{fainted:true,hp:0},primarina:{fainted:false,hp:1}},opponent:{whimsicott:{fainted:false,hp:1},staraptor:{fainted:true,hp:0}}}};
const world={own:[inc,pri],opponent:[whim,star],bench:{own:[],opponent:[]},allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:true}};
const req={joint:true,ledger,scenarios:[{...world,own:[pri],opponent:[whim]}]};
const pub={active:{p1a:{species:'incineroar',hp:'0 fnt'},p1b:{species:'primarina',hp:'100/100'},p2a:{species:'whimsicott',hp:'100/100'},p2b:{species:'staraptor',hp:'0 fnt'}}};
function native(){return createPosition(owner,world,ledger);}
function seed(){return runPolicy(req,'recovery-seed',()=>{},{maxChoose:480,remainingMsAtDispatch:3000,softMs:2985}).actions[0].slate;}
test('real lone-slot-B native menu admits compact actor rows only through one-to-one legal correction',()=>{
 const b=native();try{
  const legal=owner.legal(b,0),p=plan(b.p1,legal,pub),slate=seed();assert.ok(p);assert.ok(slate.length>0);
  assert.equal(slate.filter(a=>p.commands.get(key(a))).length,0);
  const selected=slate.map(a=>remapRow(a,p,req)).filter(Boolean);assert.ok(selected.length>0);
  for(const x of selected){
   assert.ok(legal.includes(x.choice));assert.ok(x.choice.startsWith('pass,'));
   assert.equal(x.actions[0].slot,1);assert.equal(x.actions[0].actor,'primarina');
   assert.deepEqual(inverseRow(x.actions,p,req),slate.find(y=>y[0].move===x.actions[0].move&&y[0].target===x.actions[0].target));
  }
 }finally{b.destroy();}
});
test('unsafe identity, transform, faint/empty disagreement, wait and Commander-like linked state fail closed',()=>{
 const b=native();try{
  const s=b.p1,legal=owner.legal(b,0),[a,z]=s.active;
  const forged=(change,extra={})=>({...s,active:[a,{...z,...change}],...extra});
  assert.equal(plan(forged({transformed:true}),legal,pub),null);
  assert.equal(plan(forged({illusion:{}}),legal,pub),null);
  assert.equal(plan(forged({volatiles:{commanding:{}}}),legal,pub),null);
  assert.equal(plan({...s,pokemon:[...s.pokemon,z]},legal,pub),null);
  assert.equal(plan({...s,activeRequest:{...s.activeRequest,wait:true}},legal,pub),null);
  assert.equal(plan({...s,requestState:'switch'},legal,pub),null);
  assert.equal(plan({...s,active:[{...a,hp:1},z]},legal,pub),null);
  assert.equal(plan({...s,active:[z,a]},legal,pub),null);
  assert.equal(plan(s,['move 1, move 2'],pub),null);
 }finally{b.destroy();}
});
test('ambiguous/unknown foe HP, mismatched projected identities and illegal targets never get repaired',()=>{
 const b=native();try{
  const legal=owner.legal(b,0),row=[{slot:0,actor:'primarina',kind:'move',move:'moonblast',target_side:'foe',target:'whimsicott',mega:null}];
  assert.ok(remapRow(row,plan(b.p1,legal,pub),req));
  for(const active of [{...pub.active,p2a:{species:'whimsicott',hp:'?'}},
   {...pub.active,p2b:{species:'whimsicott',hp:'0 fnt'}},
   {...pub.active,p2a:{species:'whimsicott',hp:'0/100'}}])
   assert.equal(remapRow(row,plan(b.p1,legal,{active}),req),null);
  const p=plan(b.p1,legal,pub);
  assert.equal(remapRow([{...row[0],move:'not-a-move'}],p,req),null);
  assert.equal(remapRow([{...row[0],actor:'incineroar'}],p,req),null);
  assert.equal(remapRow([{...row[0],slot:1}],p,req),null);
  assert.equal(remapRow([{...row[0],target:'staraptor'}],p,req),null);
  assert.equal(projectionMatches({...req,scenarios:[{...world,own:[inc]}]},p),false);
 }finally{b.destroy();}
});
test('wrapper remaps only within original legal mapper, reverses projected verification keys, leaves clock/cap unchanged',async()=>{
 const b=native();try{
  const side=b.p1,legal=owner.legal(b,0),p=plan(side,legal,pub),slate=seed();
  const sides=[side];Object.defineProperty(sides,1,{get(){throw Error('No hidden opposing Side access');}});
  const observed={sides,log:['|switch|p1a: I|Incineroar, L50|100/100','|switch|p1b: P|Primarina, L50|100/100','|switch|p2a: W|Whimsicott, L50|100/100','|switch|p2b: S|Staraptor, L50|100/100','|faint|p1a: I','|faint|p2b: S','|turn|4']};
  const records=[],mark={};let received;
  const mock={invalidate(){},isCurrent(){return true;},drain(){},async decide(a){
   assert.equal(a.deadlineAt,12345);assert.equal(a.options.maxChoose,480);records.push(a.request);
   const s=a.arm==='recovery-seed'?slate:a.request.candidates.slice(0,1);
   const choice=a.map([{slate:s}]);assert.ok(legal.includes(choice));a.onIncumbent({choice,state_revision:2});return {choice};
  }};
  const w=wrap(mock,observed,0,legal,mark),args={request:req,arm:'recovery-seed',deadlineAt:12345,options:{maxChoose:480},
   map(raw){received=raw[0].slate;return p.commands.get(key(received[0]));},onIncumbent(){}};
  const a=await w.decide(args);assert.ok(legal.includes(a.choice));assert.ok(received.every(r=>r[0].slot===1));assert.equal(mark.slot_remap_selected,true);
  const candidates=received.slice(0,2);assert.ok(candidates.length===2);
  await w.decide({...args,arm:'recovery-verify',request:{...req,candidates,scenarios:[req.scenarios[0],req.scenarios[0]]}});
  assert.ok(records[1].candidates.every(r=>r[0].slot===0));assert.equal(mark.slot_inverse_rows,2);
 }finally{b.destroy();}
});
