'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {eligible,qualifies}=require('../../tools/practice_terminal_gate.cjs');
test('a cut-off, short-horizon gain, partial disagreement or insufficient actual losses is not proof',()=>{
 const win={criterion:'completed-outcomes',changed:true,best:1,seeds:2,replies:2,terminal_counts:[[1,3],[4,0]],delta:1.25};
 assert.equal(qualifies(win),true); // one baseline win, TWO losses and a draw.
 for(const p of [null,{...win,changed:false},{...win,criterion:'matched-two-turn-utility'},{...win,delta:1},{...win,delta:1.12},{...win,terminal_counts:[[1,3],[3,1]]}])assert.equal(qualifies(p),false);
});
test('exclude missing brings, unrevealed reserves, full doubles, and unverified Commander links',()=>{
 const mon=species=>({species}),s={known_four:{own:true,opponent:true},own:[mon('a'),mon('b')],opponent:[mon('c'),mon('d')],bench:{own:[],opponent:[]}},req={scenarios:[s],ledger:{interactions:{}}};
 assert.equal(eligible(req),false);req.ledger.interactions.opponent={host:'c',partner:'e'};assert.equal(eligible(req),false);
 req.ledger.interactions.opponent.partner='d';assert.equal(eligible(req),true);s.bench.own.push(mon('e'));assert.equal(eligible(req),false);
 s.bench.own=[];s.own.pop();req.ledger.interactions={};assert.equal(eligible(req),true);s.known_four.opponent=false;assert.equal(eligible(req),false);s.known_four.opponent=true;req.verification_unsupported=true;assert.equal(eligible(req),false);
});
test('exhaustive residual Protect control is not a claim that the bounded nominee set retains it',()=>{
 const {runPolicy}=require('../../tools/practice_terminal_gate.cjs');
 const m=(species,ability,moves)=>({species,ability,moves,nature:'Timid',evs:{hp:2,spa:32,spe:32}});
 const scenario={own:[m('heatran','flashfire',['protect','earthpower'])],opponent:[m('froslass','cursedbody',['shadowball'])],
  allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:true}};
 const ledger={turn:6,field:{},sides:{},pokemon:{own:{heatran:{hp:.005,active_turns:2,protected_turn:5,protect_chain:1}},opponent:{froslass:{hp:.1,status:'psn',active_turns:2}}}};
 const seen=[],r=runPolicy({joint:true,scenarios:[scenario],ledger},'recovery-seed',e=>seen.push(e),{maxChoose:480,softMs:10000});
 assert.equal(r.reason,'terminal: no competing plan');assert.deepEqual(seen.map(e=>e.stage),['public-actor']);
 assert.equal(seen[0].actions[0].slate[0][0].move,'earthpower');
});
