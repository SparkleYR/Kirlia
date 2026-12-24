'use strict';
// Persistent matched reference worker for offline synthetic evaluator only.
const path=require('node:path'),cp=require('node:child_process'),readline=require('node:readline');
const {Simulator}=require('../../../../src/python/kirlia/simulator/bridge.cjs');
const {arenaLegal}=require('../../../../tools/recovery_menu.cjs');
const root=path.resolve(process.argv[2]),pin='7aa073fb2e466ad984fa24619312f87e42543a46',format='gen9championsvgc2026regmd';
if(cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()!==pin)throw Error('Wrong exact native reference');
cp.execFileSync('git',['diff','--quiet','HEAD','--','sim','data','lib','config/formats.ts'],{cwd:root});
const sim=require(path.join(root,'dist/sim/index.js')),{extractChannelMessages}=require(path.join(root,'dist/sim/battle.js')),owner={sim,clone:Simulator.prototype.clone,legal:Simulator.prototype.legal};
const norm=l=>l&&l!=='|'&&!l.startsWith('|t:|');
let b,events=[],waiting=[],stats={submitted:0,replayed:0,validations:0,clone_calls:0,rejected:0};
function create(teams,seed){if(b)b.destroy();const parsed=teams.map(t=>sim.Teams.import(t));
 for(const t of parsed){const errors=new sim.TeamValidator(format).validateTeam(structuredClone(t))||[];if(errors.length)throw Error(errors);}
 b=new sim.Battle({formatid:format,seed,send(type,data){if(type==='sideupdate')events.push(String(data));},p1:{name:'p1',team:parsed[0]},p2:{name:'p2',team:parsed[1]}});waiting=b.sides.map(s=>!!s.requestState);events=[];}
function apply(cmds,replay=false){const pending=b.sides.map(s=>!!s.requestState);if(cmds.length!==2)throw Error('Expected both seat slots');
 for(let j=0;j<2;j++)if(pending[j]!==Boolean(cmds[j]!==null))throw Error('Wrong pending slot');
 for(let j=0;j<2;j++)if(pending[j]){
  if(replay)stats.replayed++;else stats.submitted++;
  if(!b.choose(b.sides[j].id,cmds[j]))throw Error('Native declined raw command '+j+': '+b.sides[j].choice.error);
 }waiting=b.sides.map(s=>!!s.requestState);}
function attempt(j,cmd,replay=false){
 if(![0,1].includes(j)||!waiting[j]||typeof cmd!=='string')throw Error('No pending side for raw attempt');
 events=[];
 if(replay)stats.replayed++;else stats.submitted++;
 const ok=b.choose(b.sides[j].id,cmd);
 if(ok){waiting[j]=false;const complete=!waiting.some(Boolean);if(complete)waiting=b.sides.map(s=>!!s.requestState);return {kind:'accepted',complete,data:complete?view(false):null};}
 if(!replay)stats.rejected++;
 const id=b.sides[j].id,req=b.sides[j].activeRequest;
 const emitted=events.some(e=>e.startsWith(id+'\n|error|[Unavailable choice]'))&&events.some(e=>e.startsWith(id+'\n|request|'))&&req?.update===true;
 if(emitted){
  return {kind:'unavailable',request:JSON.parse(JSON.stringify(req)),public:extractChannelMessages(b.log.join('\n'),[0])[0].filter(norm),turn:b.turn};
 }
 return {kind:'invalid'}; // do not reveal private error strings to policy
}
function view(authority=false){
 const pub=extractChannelMessages(b.log.join('\n'),[0])[0].filter(norm);
 const requests=b.sides.map(s=>s.requestState?JSON.parse(JSON.stringify(s.activeRequest)):null);
 const result={turn:b.turn,over:b.ended,winner:b.winner||null,public:pub,requests};
 // Authority diagnostics are returned separately and NEVER offered to policy.
 if(authority)result.authority=b.sides.map((s,j)=>s.requestState?(stats.validations++,arenaLegal(owner,b,j).sort()):[]);
 return result;
}
const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
rl.on('line',line=>{
 let ans;
 try{
  const t=JSON.parse(line);
  if(t.op==='start'){create(t.teams,t.seed);ans=view(!!t.authority);}
  else if(t.op==='restore'){
   create(t.teams,t.seed);
   const f=t.fork_at;
   if(f!==undefined&&f!==null&&(!Number.isInteger(f)||f<0||f>t.history.length||!Array.isArray(t.roll_seed)||t.roll_seed.length!==4))throw Error('Invalid fork boundary');
   for(let i=0;i<=t.history.length;i++){
    if(i===f){if(b.ended||b.sides.some(s=>s.requestState!=='move'))throw Error('Fork not at ordinary simultaneous phase');b.prng=new sim.PRNG(t.roll_seed);}
    if(i<t.history.length){
     if(t.attempt_history){
      const rows=t.attempt_history[i];if(!Array.isArray(rows))throw Error('Incomplete raw-attempt history');
      const accepted=[null,null];let completed=false;
      for(const row of rows){const z=attempt(row.seat,row.cmd,true);if(z.kind!==row.kind)throw Error('Native retry restore diverged');if(z.kind==='accepted'){accepted[row.seat]=row.cmd;completed=!!z.complete;}}
      if(!completed||JSON.stringify(accepted)!==JSON.stringify(t.history[i]))throw Error('Retry restore incomplete');
     }else apply(t.history[i],true);
    }
   }
   ans=view(!!t.authority);
  }
  else if(t.op==='step'){apply(t.cmds);ans=view(!!t.authority);}
  else if(t.op==='attempt'){ans=attempt(t.seat,t.cmd);}
  else if(t.op==='authority'){ans=view(true);}
  else if(t.op==='clone'){const c=owner.clone(b);stats.clone_calls++;c.destroy();ans={ok:true};}
  else if(t.op==='stats'){ans={...stats,rss:process.memoryUsage().rss};}
  else if(t.op==='close'){if(b)b.destroy();b=null;ans={ok:true};}
  else throw Error('Unknown teacher RPC operation');
  process.stdout.write(JSON.stringify({ok:true,result:ans})+'\n');
 }catch(e){process.stdout.write(JSON.stringify({ok:false,error:String(e)})+'\n');}
});
