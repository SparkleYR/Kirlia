'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {owner}=require('../../tools/strategy_eval.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {advance,profile,runPolicy}=require('../../tools/practice_survival_policy.cjs');
const {entries,exposureReplies,harm,dominates}=require('../../tools/practice_switch_entry.cjs');
const {actions,privateWorldBoard}=require('../../tools/recovery_actions.cjs');
const id=s=>s.replace(/[^a-z0-9]/gi,'').toLowerCase();
function fixture(reversed=false){
 const named=require('../../src/python/kirlia/resources/md-practice.json').sets.map(x=>({species:id(x.name),ability:id(x.ability),item:id(x.item),moves:x.moves.map(id),nature:x.nature,evs:Object.fromEntries(['hp','atk','def','spa','spd','spe'].map((k,i)=>[k,x.points[i]]))}));
 const [mence,incin,,,prima,sneas]=named,own=reversed?[sneas,incin]:[incin,sneas];
 // Synthetic public hypothesis, not an inference about the opponent's real sheet.
 const fros={species:'froslassmega',ability:'snowwarning',moves:['blizzard','shadowball','protect'],nature:'Timid',evs:{hp:2,spa:32,spe:32}};
 const s={own,opponent:[{...sneas,moves:['closecombat','direclaw','protect']},fros],bench:{own:[mence,prima],opponent:[]},allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:false}};
 return {scenarios:[s],ledger:{turn:2,field:{weather:{id:'snowscape',remaining:[3,3]}},sides:{},pokemon:{own:{incineroar:{hp:1,active_turns:1},sneasler:{hp:1,active_turns:1}},opponent:{froslassmega:{hp:1},sneasler:{hp:1,active_turns:1}}}}};
}
for(const reversed of [false,true])test('native switch recipient in '+(reversed?'B':'A')+' takes Blizzard; the vacated Incineroar must not stand in for it',()=>{
 const req=fixture(reversed),s=req.scenarios[0],b=createPosition(owner,s,req.ledger);
 try{
 const cmd=reversed?'move 4, switch 3':'switch 3, move 4',slot=+reversed;
 const foe=profile(b,1),cols=exposureReplies(b,foe,entries(b.p1,cmd)),threat='move 1 '+(slot+1)+', move 1';
 assert.ok(foe.legal.includes(threat));assert.ok(cols.includes(threat));
 const pivot=advance(b,cmd,threat,0,s.known_four,()=>{});
 assert.ok(harm(pivot));assert.equal(pivot.entryKOs,1);
 const control=reversed?'move 4, switch 4':'switch 4, move 4';
 const alt=advance(b,control,threat,0,s.known_four,()=>{});assert.equal(alt.entryKOs,0);
 const incumbent=actions(b.p1,cmd,privateWorldBoard(b)),opts={maxChoose:478,softMs:120000,remainingMsAtDispatch:120000};
 for(const arm of ['survival-pre-entry-ablation','survival-verify']){
 const r=runPolicy({...req,incumbent},arm,()=>{},opts);
 assert.equal(r.complete,true);
 if(arm==='survival-verify'){assert.ok(r.progress.entry_review.uncompensated>0);assert.equal(r.progress.entry_review.changed,true);assert.equal(r.actions[0].slate[0][slot].switch_to,'primarina');}
 else assert.deepEqual(r.actions[0].slate[0],incumbent);
 }
 }finally{b.destroy();}
});
test('explicit safe alternate is selected by the offline verifier, without sacrificing its partner',()=>{
 const req=fixture(),s=req.scenarios[0];
 s.bench.own[1]={species:'gholdengo',item:'leftovers',ability:'goodasgold',moves:['makeitrain','shadowball','protect','nastyplot'],evs:{hp:32,spa:32,spd:2},nature:'Modest'};
 const b=createPosition(owner,s,req.ledger);
 try{
  const cmd='switch 3, move 4',incumbent=actions(b.p1,cmd,privateWorldBoard(b)),result=runPolicy({...req,incumbent},'survival-verify',()=>{},{maxChoose:478,softMs:120000,remainingMsAtDispatch:120000});
  assert.equal(result.complete,true);assert.ok(result.nodes<=478);
  const [a,p]=result.actions[0].slate[0];assert.equal(a.switch_to,'gholdengo');assert.equal(p.move,'protect');
  const e=result.progress.entry_review;assert.ok(e.uncompensated>0);assert.equal(e.alternative_uncompensated,0);assert.ok(e.root_delta>0&&e.follow_delta>0);
  const interrupted=runPolicy({...req,incumbent},'survival-verify',()=>assert.fail('Incomplete work published'),{maxChoose:20,softMs:120000,remainingMsAtDispatch:120000});
  assert.equal(interrupted.complete,false);assert.equal(interrupted.nodes,20);
 }finally{b.destroy();}
});
test('native equal exchange: partner finishes an opposing piece while the entrant faints; no free-sacrifice label',()=>{
 const req=fixture(),s=req.scenarios[0];req.ledger.pokemon.own.sneasler.active_turns=0;req.ledger.pokemon.opponent.sneasler.hp=.01;
 const b=createPosition(owner,s,req.ledger);try{
  const c=advance(b,'switch 3, move 3 1','move 1 1, move 1',0,s.known_four,()=>{});
  assert.deepEqual([c.entryKOs,c.own,c.foe],[1,1,1]);assert.equal(harm(c),false);
 }finally{b.destroy();}
});
test('an even sacrifice is not an unanswered entry death; new exposure or lost material cannot be called a safe improvement',()=>{
 const z=(own,foe,entryKOs=0,newTempo=[])=>({own,foe,entryKOs,newTempo});
 assert.equal(harm(z(1,1,1)),false);assert.equal(harm(z(1,0,0)),false);
 assert.equal(dominates([z(1,0,1)],[z(1,0,0)]),false);
 assert.equal(dominates([z(1,0,1),z(0,1)],[z(0,0),z(0,0)]),false);
 assert.equal(dominates([z(1,0,1)],[z(0,0,0,['tailwind'])]),false);
 assert.equal(dominates([z(1,0,1)],[z(0,0)]),true);
});
test('observed snow and native Snowscape hydrate the same condition, accuracy and remaining time without mutating the ledger',()=>{
 const reference=new Map();
 for(const name of ['snow','snowscape']){
  const req=fixture(),s=req.scenarios[0];req.ledger.field.weather.id=name;req.ledger.field.weather.remaining=[3,5];
  req.ledger.pokemon.own.sneasler.active_turns=0;req.ledger.pokemon.opponent.sneasler.hp=.01;
  for(const [index,remaining] of [[0,3],[1,5]]){
   const b=createPosition(owner,s,req.ledger,index);try{
    assert.equal(req.ledger.field.weather.id,name);
    assert.equal(b.field.effectiveWeather(),'snowscape');assert.equal(b.field.weatherState.duration,remaining);
    const c=advance(b,'switch 3, move 3 1','move 1 1, move 1',0,s.known_four,()=>{});
    assert.equal(c.entryKOs,1);
    // Native serialized battle includes the wall clock in |t:| protocol rows;
    // it is not a battle variable. Compare everything else including native RNG.
    const normalized=c.x.replace(/\|t:\|\d+/g,'|t:|<clock>');
    if(reference.has(index))assert.equal(normalized,reference.get(index));else reference.set(index,normalized);
   }finally{b.destroy();}
  }
 }
});
