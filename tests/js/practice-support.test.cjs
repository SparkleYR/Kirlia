'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {owner}=require('../../tools/strategy_eval.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {profile,replies}=require('../../tools/practice_survival_policy.cjs');
const {portfolio,menu,canFake,choose,runPolicy}=require('../../tools/practice_support_policy.cjs');
const {actions,privateWorldBoard}=require('../../tools/recovery_actions.cjs');
const {regs,design}=require('../../tools/practice_support_trial.cjs');
function fixture({fresh=true,wide=false,swap=false}={}){
 const m=(species,ability,moves)=>({species,ability,moves,item:'',nature:'Serious',evs:{hp:32,spe:32,spa:2}});
 const own=[m('rillaboom','grassysurge',['fakeout','woodhammer','grassyglide','uturn']),
 m('heatran','flashfire',['heatwave','earthpower','protect','flashcannon'])];
 const opp=[wide?m('pelipper','drizzle',['wideguard','tailwind','hydropump','protect']):m('whimsicott','prankster',['encore','tailwind','moonblast','protect']),
  m('gholdengo','goodasgold',['makeitrain','shadowball','protect','nastyplot'])];
 const bench={own:[m('primarina','liquidvoice',['hypervoice','protect'])],opponent:[m('incineroar','intimidate',['fakeout','flareblitz'])]};
 if(swap)own.reverse();
 const ledger={turn:2,field:{},sides:{},pokemon:{own:{rillaboom:{hp:1,active_turns:fresh?0:1,last_move:fresh?null:'woodhammer'},heatran:{hp:1,active_turns:1,last_move:'protect'}},
  opponent:Object.fromEntries(opp.map(x=>[x.species,{hp:1,active_turns:1}]))}};
 const s={own,opponent:opp,bench,allow_mega:{own:false,opponent:false},known_four:{own:false,opponent:false}};
 return {s,ledger};
}
for(const swap of [false,true])test('targets slot correctly after Protect, pairs fresh Fake Out with real damage; swap='+swap,()=>{
 const {s,ledger}=fixture({swap}),b=createPosition(owner,s,ledger);
 try{
  const anchor=swap?'move 1, move 2 1':'move 2 1, move 1',p=portfolio(b,anchor);
  const tags=(side,c)=>actions(side,c,privateWorldBoard(b));
  assert.ok(p);assert.deepEqual(p.encore.map(c=>tags(b.p2,c).find(a=>a.move==='encore').target),['heatran']);
  assert.deepEqual(p.fake.map(c=>tags(b.p1,c).find(a=>a.move==='fakeout').target),['whimsicott']);
  assert.ok(p.replies.some(c=>tags(b.p2,c).some(a=>a.move==='protect')));
  assert.ok(p.replies.some(c=>tags(b.p2,c).some(a=>a.kind==='switch')));
  const baseline=replies(profile(b,1));assert.ok(!baseline.some(c=>tags(b.p2,c).some(a=>a.move==='encore')));
  // Play the paired commands in the actual engine; a flinch denial is useful
  // even when the same combo does nothing through Protect.
  const pair=p.fake[0],col=p.encore[0],play=(row,col)=>{
   const x=owner.clone(b);try{x.choose('p1',row);x.choose('p2',col);return x.log.join('\n');}finally{x.destroy();}
  };
  const outcome=play(pair,col);assert.match(outcome,/\|cant\|p2a: Whimsicott\|flinch/);
  const prot=menu(b,1).find(z=>z.t[0]?.protect&&z.t[1]?.hit);assert.ok(prot);
  assert.doesNotMatch(play(pair,prot.c),/\|cant\|p2a: Whimsicott\|flinch/);
 }finally{b.destroy();}
});
test('late Fake Out is not reserved; both meaningful Encore targets survive preparation',()=>{
 const {s,ledger}=fixture({fresh:false}),b=createPosition(owner,s,ledger);
 try{const p=portfolio(b,'move 2 1, move 1');
  assert.deepEqual(p.fake,[]);assert.deepEqual(p.encore.map(c=>actions(b.p2,c,privateWorldBoard(b)).find(a=>a.move==='encore').target).sort(),['heatran','rillaboom']);
 }finally{b.destroy();}
});
test('spread anchor retains Wide Guard with real damage, not user double Protect',()=>{
 const {s,ledger}=fixture({wide:true}),b=createPosition(owner,s,ledger);
 try{const p=portfolio(b,'move 2 1, move 1');assert.ok(p.wide&&p.replies.includes(p.wide));
  assert.ok(!portfolio(b,'move 2 1, move 2 1')?.wide);
 }finally{b.destroy();}
});
test('incumbent survives a cutoff or a candidate winning only the immediate score',()=>{
 assert.equal(choose(['old','new'],s=>s==='old'?[1,1]:[2,2],s=>s==='old'?[1,1]:[1,0]),'old');
 assert.equal(choose(['old','new'],s=>s==='old'?[1,1]:[0,8],()=>[2]),'old');
 const {s,ledger}=fixture(),b=createPosition(owner,s,ledger);
 try{
  const incumbent=actions(b.p1,'move 2 1, move 1',privateWorldBoard(b));
  const r=runPolicy({scenarios:[s],ledger,incumbent},'support-verify',()=>assert.fail('partial override'),{maxChoose:2,softMs:5000,remainingMsAtDispatch:5000});
  assert.equal(r.complete,false);assert.equal(r.nodes,2);
 }finally{b.destroy();}
});
test('holdout design uses separate events, same brings and both seats per seed and arm',()=>{
 assert.equal(regs.length,5);assert.equal(new Set(regs.map(r=>r.event)).size,5);
 assert.equal(regs.filter(r=>r.encore).length,4);
 for(const r of regs){const c=design(r.id);assert.equal(c.length,8);assert.equal(new Set(c.map(z=>z.bring)).size,2);
  for(let j=0;j<8;j+=2){assert.deepEqual(c[j].bring,c[j+1].bring);assert.notEqual(c[j].arm,c[j+1].arm);
   assert.equal(r.team[Number(c[j].bring[0])-1].species,'Whimsicott');}}
});
test('public reactive opponent only punishes a current opening; prior entry, other side and active lock are not free targets',()=>{
 const {opportunities}=require('../../tools/practice_support_opponent.cjs');
 const lines=['|switch|p1a: X|Heatran, L50|100/100','|switch|p1b: F|Sneasler, L50|100/100','|switch|p2a: W|Whimsicott, L50|100/100','|move|p2a: W|Tailwind|p2a: W','|move|p1a: X|Protect|p1a: X','|move|p1b: F|Fake Out|p2a: W'];
 assert.deepEqual([...opportunities(lines,'p1')].sort(),['heatran','sneasler']);
 assert.deepEqual([...opportunities([...lines,'|-start|p1a: X|Encore','|switch|p1b: Y|Salamence, L50|100/100'],'p1')],[]);
 assert.deepEqual([...opportunities([...lines,'|faint|p1a: X','|move|p1b: F|Close Combat|p2a: W'],'p1')],[]);
});
test('native immediate Encore into Rillaboom’s last Wood Hammer differs from Encore into Heatran’s Protect',()=>{
 const {s,ledger}=fixture({fresh:false}),b=createPosition(owner,s,ledger);try{
  const p=portfolio(b,'move 2 1, move 1');for(const c of p.encore){
   const x=owner.clone(b);try{
    const a=actions(x.p2,c,privateWorldBoard(x)).find(a=>a.move==='encore');
    assert.ok(x.choose('p1','move 2 1, move 1'));assert.ok(x.choose('p2',c));
    const data=x.log.join('\n');
    const victim=a.target==='heatran'?'p1b: Heatran':'p1a: Rillaboom';
    assert.ok(data.includes('|-start|'+victim+'|Encore'));
    assert.ok(data.includes('|move|'+victim+'|'+(a.target==='heatran'?'Protect':'Wood Hammer')));
   }finally{x.destroy();}
  }
 }finally{b.destroy();}
});
test('fresh-seed sensitivity fully crosses the two opposing brings with both seeds and both physical seats',()=>{
 for(const r of regs.filter(x=>x.encore)){
  const cells=design(r.id,{crossed:true});
  assert.deepEqual([...new Set(cells.map(x=>x.seed))],[11483,59221]);
  assert.equal(cells.length,16);
  for(const seed of [11483,59221])for(const seat of [0,1]){
   const z=cells.filter(x=>x.seat===seat&&x.seed===seed);
   assert.equal(new Set(z.map(x=>x.bring)).size,2);
   assert.equal(new Set(z.map(x=>x.arm+','+x.order)).size,4);
  }
 }
});
