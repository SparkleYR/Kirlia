'use strict';
// Second native instance, no menu enumeration, actor, teacher, or PRNG reset.
const path=require('node:path'),crypto=require('node:crypto'),A=require('node:assert/strict'),base=path.resolve('out/engine/md/upstream/dist/sim'),sim=require(base),{extractChannelMessages}=require(path.join(base,'battle.js'));
const home=sim.Teams.import(require('../../src/python/kirlia/resources/md-practice.json').paste);
const H=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function independent(r,m){const c=r.c,opp=c.r<0?require('../../tests/fixtures/competitive/md-clock-holdout-v1.json').rosters[0].team:m.rosters[c.r].team;A.equal(r.status,'complete');
 const teams=c.seat?[opp,home]:[home,opp],b=new sim.Battle({formatid:'gen9championsvgc2026regmd',seed:[381,c.seed,1903,c.seed*787%65536],send(){},p1:{name:c.seat?'Reference':'Practice',team:structuredClone(teams[0])},p2:{name:c.seat?'Practice':'Reference',team:structuredClone(teams[1])}});
 let n=0;try{for(const {phase,cmds} of r.steps){A.equal(b.ended,false);A.deepEqual(phase,b.sides.map(s=>s.requestState||''));for(let i=0;i<2;i++)if(phase[i]){A.ok(b.choose(b.sides[i].id,cmds[i]));n++;}else A.equal(cmds[i],null);}
 A.ok(b.ended);A.equal(b.turn,r.terminal.turns);A.equal(b.winner||'draw',r.terminal.winner);A.equal(H(extractChannelMessages(b.log.join('\n'),[0])[0].filter(x=>x&&x!=='|'&&!x.startsWith('|t:|'))),r.terminal.sha);return n;
 }finally{b.destroy();}}
module.exports={independent};
