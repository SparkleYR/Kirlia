'use strict';
// Replay every frozen trace and audit every native-only raw command on a fresh
// native clone with the same input RNG and originally submitted other pair.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),cp=require('node:child_process'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs'),root=path.resolve(process.argv[2]),pin='7aa073fb2e466ad984fa24619312f87e42543a46';
if(cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()!==pin)throw Error('Wrong oracle pin');
const sim=require(path.join(root,'dist/sim/index.js')),owner={sim,clone:Simulator.prototype.clone};
const {extractChannelMessages}=require(path.join(root,'dist/sim/battle.js'));
const read=p=>zlib.gunzipSync(fs.readFileSync(p)).toString('utf8').trim().split('\n').map(x=>JSON.parse(x));
const key=(c,i,s)=>[c.group,c.num,c.seat,i,s].join(':');
const index=new Map(read(process.argv[4]).map(r=>[key(r,r.step,r.side),r.commands]));
const traces=read(process.argv[3]),norm=l=>l&&l!=='|'&&!l.startsWith('|t:|'),sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const pub=b=>extractChannelMessages(b.log.join('\n'),[0])[0].filter(norm);
function step(b,cmds){const pending=b.sides.map(s=>!!s.requestState);for(let j=0;j<2;j++)if(pending[j]&&!b.choose(b.sides[j].id,cmds[j]))throw Error('Native choice rejected on branch '+j+': '+cmds[j]);}
const t0=performance.now();let n=0;
for(const c of traces){
 if(c.status!=='complete')continue;
 const b=new sim.Battle({formatid:'gen9championsvgc2026regmd',seed:c.seed,send(){},p1:{name:'p1',team:sim.Teams.import(c.teams[0])},p2:{name:'p2',team:sim.Teams.import(c.teams[1])}});
 try{for(const [i,phase] of c.steps.entries()){
   const before=pub(b).length;
   for(const side of [0,1])for(const cmd of index.get(key(c,i,side))||[]){
    const r={group:c.group,num:c.num,seat:c.seat,step:i,side,cmd};let w;
    try{
     w=owner.clone(b);const cmds=phase.cmds.slice();cmds[side]=cmd;step(w,cmds);
     Object.assign(r,{suffix_sha256:sha(pub(w).slice(before)),pending:w.sides.map(s=>!!s.requestState),turn:w.turn,ended:w.ended,winner:w.winner||null});
    }catch(e){r.error=String(e)}finally{w?.destroy();process.stdout.write(JSON.stringify(r)+'\n');n++;}
   }
   step(b,phase.cmds);
  }
  if(JSON.stringify(pub(b))!==JSON.stringify(c.public))throw Error('Original trace altered');
 }finally{b.destroy();}
}
console.error(JSON.stringify({branches:n,elapsed_ms:performance.now()-t0,pin}));
