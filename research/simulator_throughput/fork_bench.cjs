'use strict';
// Matched-pin microbenchmark only, fixed verified synthetic replay. No policy.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),zlib=require('node:zlib'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs');
const root=path.resolve(process.argv[2]),trace=JSON.parse(zlib.gunzipSync(fs.readFileSync(process.argv[3]))),pin='7aa073fb2e466ad984fa24619312f87e42543a46';
if(trace.revision!==pin||cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()!==pin)throw Error('Wrong matched native pin');
const sim=require(path.join(root,'dist/sim/index.js')),owner={sim,clone:Simulator.prototype.clone};
const {extractChannelMessages}=require(path.join(root,'dist/sim/battle.js'));
const c=trace.full[0];if(c.status!=='complete')throw Error('Fixed trace unavailable');
const team=c.teams.map(x=>sim.Teams.import(x));
const b=new sim.Battle({formatid:trace.format,seed:c.seed,p1:{name:'p1',team:team[0]},p2:{name:'p2',team:team[1]},send(){}});
function step(w,cmds){const pending=w.sides.map(s=>!!s.requestState);for(let j=0;j<2;j++)if(pending[j]&&!w.choose(w.sides[j].id,cmds[j]))throw Error('Choice declined');}
step(b,c.cmds[0]);
const hash=()=>crypto.createHash('sha256').update(JSON.stringify(b.toJSON())).digest('hex');
const before=hash(),out={},norm=l=>l&&l!=='|'&&!l.startsWith('|t:|');
function branch(kind){const w=owner.clone(b);try{
 if(kind==='turn'||kind==='full')step(w,c.cmds[1]);
 if(kind==='full'){
  for(const x of c.cmds.slice(2))step(w,x);
  if(!w.ended||w.winner!==c.winner||w.turn!==c.turn)throw Error('Rollout terminal mismatch');
 }
}finally{w.destroy()}}
try{
 // Verification of complete cloned path before timing.
 const w=owner.clone(b);try{for(const x of c.cmds.slice(1))step(w,x);const pub=extractChannelMessages(w.log.join('\n'),[0])[0].filter(norm);if(JSON.stringify(pub)!==JSON.stringify(c.public))throw Error('Native fork transcript mismatch');}finally{w.destroy()}
 for(const [name,n] of [['clone',1000],['turn',500],['full',100]]){for(let q=0;q<10;q++)branch(name);const runs=[];
  for(let rep=0;rep<3;rep++){const t=performance.now();for(let i=0;i<n;i++)branch(name);runs.push(performance.now()-t)}
  out[name]={n,ms:runs};
 }
 if(hash()!==before)throw Error('Native root mutated');
 console.log(JSON.stringify({pin,trace:{k:c.k,num:c.num,seat:c.seat},root_unchanged:true,logging:'on',runs:out},null,2));
}finally{b.destroy()}
