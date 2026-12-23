'use strict';
// Second verifier: no trial harness decisions, native menu enumeration or serialized game clone.
// Reconstruct native simulator directly from initial sheet and seed; execute only submitted commands.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto');
const engine=path.resolve('out/engine/md/upstream/dist/sim'),sim=require(engine),{extractChannelMessages}=require(path.join(engine,'battle.js'));
const ours=sim.Teams.import(require('../../src/python/kirlia/resources/md-practice.json').paste),panel=require('./panel.json').rosters;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function verify(s){
 const c=s.c,f=c.seat-1,other=c.id==='synthetic-dev'?require('../../tests/fixtures/competitive/md-clock-holdout-v1.json').rosters[0]:panel.find(x=>x.id===c.id);
 if(!other)throw Error('Unknown registration');
 const teams=f?[other.team,ours]:[ours,other.team],b=new sim.Battle({formatid:'gen9championsvgc2026regmd',seed:[363,c.seed,1357,(619*c.seed)%65536],send(){},p1:{name:f?'Reference':'Practice',team:structuredClone(teams[0])},p2:{name:f?'Practice':'Reference',team:structuredClone(teams[1])}});
 try{
  for(const [k,step] of s.steps.entries()){
   if(b.ended||b.sides.some((side,j)=>(side.requestState||'')!==step.phase[j]))throw Error('Request mismatch '+k);
   for(const [j,side] of b.sides.entries())if(step.phase[j]&&!b.choose(side.id,step.cmds[j]))throw Error('Native rejection '+k);else if(!step.phase[j]&&step.cmds[j]!==null)throw Error('Inactive command');
  }
  const pub=extractChannelMessages(b.log.join('\n'),[0])[0].filter(x=>x&&x!=='|'&&!x.startsWith('|t:|'));
  if(!b.ended||s.terminal.turns!==b.turn||s.terminal.winner!==(b.winner||'draw')||s.terminal.sha!==hash(pub))throw Error('Transcript divergence');
  return true;
 }finally{b.destroy();}
}
if(require.main===module){const arg=process.argv[2],st=fs.statSync(arg);let n=0;const records=function*(){if(st.isDirectory()){for(const e of fs.readdirSync(arg).sort())if(/^\d{3}$/.test(e))yield JSON.parse(fs.readFileSync(path.join(arg,e,'match.json')));}else if(arg.endsWith('.gz'))yield* JSON.parse(z.gunzipSync(fs.readFileSync(arg))).matches;else yield JSON.parse(fs.readFileSync(arg));};for(const x of records()){verify(x);n++;}console.log(JSON.stringify({independent_no_menu_native_verified:n}));}
module.exports={verify};
