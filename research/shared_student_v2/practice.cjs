'use strict';
// Separate local simulator release: no network, uploaded logs, screen, capture,
// clipboard, external player or phone hooks. Never accepts a partial game as input.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const A=require('../../tools/offline_arena.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),actor=require('../../tools/recovery_slot_remap_bot.cjs');
const {rank,validate,makePublicContext,explainMean}=require('./student.cjs');
const root=path.join(__dirname,'../..'),folder=process.env.KIRLIA_V2_PRACTICE_DIR?path.resolve(process.env.KIRLIA_V2_PRACTICE_DIR):path.join(root,'out','v2-offline-practice'),weights=path.join(__dirname,'weights','student.json');
const pattern=/^v2-\d{8}T\d{9}Z-[a-f0-9]{10}\.json$/,schema='kirlia-offline-shared-student-game-2',hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'),pin='362d3972f02ecc7a1cf69de7d4415e37754202df';
function args(argv){
 const o={diagnostic:false,verify:null,seed:undefined};for(let i=0;i<argv.length;i++){
  const k=argv[i];
  if(k==='--diagnostic'&&!o.diagnostic)o.diagnostic=true;
  else if(k==='--seed'&&o.seed==null){const v=argv[++i];if(!/^(0|[1-9]\d{0,4})$/.test(v)||+v>65535)throw Error('Seed must be 0..65535');o.seed=+v;}
  else if(k==='--verify'&&!o.verify){o.verify=argv[++i];if(!o.verify||o.verify.startsWith('--'))throw Error('Supply a completed v2 practice replay');}
  else if(k==='--replay-last'&&!o.verify)o.verify=':last';
  else if(k==='--debrief-last'&&!o.verify)o.verify=':debrief';
  else if(k==='--help')return {help:true};else throw Error('Unrecognized or repeated option: '+k);
 }
 if(o.verify&&(o.diagnostic||o.seed!=null))throw Error('Replay is separate from playing a new match');return o;
}
function last(dir=folder){
 const file=fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true}).filter(x=>x.isFile()&&pattern.test(x.name)).map(x=>x.name).sort().at(-1):null;
 if(!file)throw Error('No saved Kirlia v2 battle. First double-click Watch Kirlia v2 offline.cmd.');return path.join(dir,file);
}
function setup(owner,seed){
 const meta=require('../../tests/fixtures/competitive/md-recovery-panel-v1.json'),raw=zlib.gunzipSync(fs.readFileSync(path.join(root,'tests','fixtures','competitive','md-recovery-panel-v1.json.gz')),{maxOutputLength:256*1024});
 if(crypto.createHash('sha256').update(raw).digest('hex')!==meta.sha256)throw Error('Tournament registration archive mismatch');
 const arr=JSON.parse(raw).rosters.filter(r=>r.id.startsWith('recovery-top-'));if(!arr.length)throw Error('Tournament registration list empty');
 const foe=arr[crypto.createHash('sha256').update('v2-practice:'+seed).digest().readUInt32BE()%arr.length];
 return {opp:foe.id,teams:[A.team(owner,require('../../src/python/kirlia/resources/md-practice.json').paste),A.team(owner,foe.team)]};
}
function battle(owner,teams,seed){
 return new owner.sim.Battle({formatid:A.FORMAT,seed:[525,seed,733,(seed*419)%65536],send(){},p1:{name:'Trainer',team:structuredClone(teams[0])},p2:{name:'Opponent',team:structuredClone(teams[1])}});
}
function step(b,cs,phases){
 if(cs?.length!==2||phases?.length!==2)throw Error('Bad command tape');
 for(let i=0;i<2;i++){if((b.sides[i].requestState||'')!==phases[i])throw Error('Phase mismatch');}
 for(let i=0;i<2;i++){if(!phases[i]){if(cs[i]!==null)throw Error('Command in nonacting seat');continue;}
  if(typeof cs[i]!=='string'||cs[i].length>160||!b.choose(b.sides[i].id,cs[i]))throw Error('Native resolver rejected command');}
}
function replay(owner,r,print=()=>{}){
 if(r.schema!==schema||r.revision!==pin||owner.runtime.revision!==pin||!Number.isInteger(r.seed)||r.seed<0||r.seed>65535||!Array.isArray(r.trace)||r.trace.length>500||r.complete!==true)throw Error('Not a complete matching v2 offline replay');
 const {teams,opp}=setup(owner,r.seed);if(opp!==r.opponent||hash(teams)!==r.registrations_sha256)throw Error('Replay registration mismatch');
 const b=battle(owner,teams,r.seed);try{
  let printed=0;for(const z of r.trace){if(b.ended)throw Error('Command after terminal');step(b,z.commands,z.phase);const lines=A.publicLines(b);for(const l of lines.slice(printed).filter(l=>/^\|(turn|move|faint|win|tie|switch|cant)\|/.test(l)))print(l);printed=lines.length;}
  if(!b.ended||b.winner!==r.winner||b.turn!==r.turns||hash(A.publicLines(b))!==r.transcript_sha256)throw Error('Replay final transcript mismatch');return {winner:b.winner,turns:b.turn};
 }finally{b.destroy();}
}
function debrief(owner,r,model,print=console.log){
 // Verify ALL accepted commands and the final outcome *before* creating any commentary.
 replay(owner,r);
 if(hash(model)!==r.model_sha256)throw Error('Debrief requires the same student version as the saved game.');
 if(!Array.isArray(r.telemetry))throw Error('Saved v2 actor decisions missing');
 const entries=new Map();for(const z of r.telemetry.filter(x=>x.seat===0)){if(entries.has(z.revision))throw Error('Duplicate saved actor decision');entries.set(z.revision,z);}
 const {teams}=setup(owner,r.seed),b=battle(owner,teams,r.seed),notes=[];let compared=0,unknown=0,skipped=0;
 try{
  for(const [idx,z] of r.trace.entries()){
   if(z.phase[0]==='move'){
    const saved=entries.get(idx);if(!saved||saved.choice!==z.commands[0])throw Error('Saved actor record does not correspond to executed command');
    if(saved.generic)skipped++;else{
     const c=owner.clone(b);try{
      c.prng=new owner.sim.PRNG([113,174,36,41]);const pub=A.publicLines(c),board=A.board(pub),legal=arenaLegal(owner,c,0);
      if(!legal.includes(saved.anchor))throw Error('Nonlegal saved actor decision');
      const h=makePublicContext(c.sides[0],teams[0],0,pub),v=rank(model,c.dex,h,legal,saved.anchor,Infinity,{diagnostic:true});
      if(v.unsupported)unknown++;else compared++;
      if(v.revised){const words=cmd=>cmd.split(', ').map((part,k)=>{
       const active=c.p1.active[k];if(!active||active.fainted||part==='pass')return 'pass';
       return active.species.name+': '+A.desc(c,0,k,part,board);
      }).join(' + ');
       const hud=Object.entries(board.active).filter(([,m])=>m&&!/^0(?: |\/|$)/.test(m.hp)).map(([slot,m])=>slot+' '+m.species+' '+m.hp).join(' | ');
       notes.push({turn:b.turn,gain:v.gain,board:hud,terms:explainMean(model,c.dex,h,legal,saved.anchor,v.choice),actor:words(saved.anchor),candidate:words(v.choice),executed:words(saved.choice),used:saved.choice===v.choice});
      }
     }finally{c.destroy();}
    }
   }
   step(b,z.commands,z.phase);
  }
  if(hash(A.publicLines(b))!==r.transcript_sha256)throw Error('Debrief changed original state; refusing to report');
 }finally{b.destroy();}
 notes.sort((a,b)=>b.gain-a.gain||a.turn-b.turn);
 print('Completed v2 match only | '+r.turns+' turns | '+(r.winner||'tie')+' | '+compared+' public decisions compared, '+unknown+' unsupported, '+skipped+' generic actor fallbacks.');
 print('Mode played: '+r.mode+'. '+(model.calibration_gate?'The student passed its development calibration.':'The experimental student failed calibration; its suggestions below are not qualified advice.'));
 print('The following are disagreements, NOT proven mistakes or alternative wins. The score estimates improvement over the saved actor under the synthetic teacher, not the probability of winning this game.');
 if(!notes.length)print('No alternative crossed the fixed '+(100*model.margin).toFixed(1)+'-point margin on reconstructable public decisions.');
 for(const q of notes.slice(0,3)){print('Turn '+q.turn+' | candidate score +'+(100*q.gain).toFixed(1)+' estimated points | '+(q.used?'candidate played':'candidate not played'));print('Board: '+q.board);print('Actor: '+q.actor);print('Experimental candidate: '+q.candidate);print('Actually played: '+q.executed);
  const terms=q.terms.terms.map(t=>t.name.replaceAll('_',' ')+(t.points>=0?' +':' ')+(100*t.points).toFixed(1));print('Largest model terms versus actor (win-point units): '+terms.join(', ')+'. Bootstrap uncertainty penalty: '+(100*q.terms.uncertainty_penalty).toFixed(1)+'. These describe the prediction, not verified battle causes.');}
 return {compared,unknown,skipped,disagreements:notes.length};
}
async function play(owner,model,seed,diagnostic,print){
 if(owner.runtime.revision!==pin)throw Error('Wrong M-D simulator revision. Run python tools/setup_simulator.py --regulation M-D.');
 const {teams,opp}=setup(owner,seed),b=battle(owner,teams,seed),bots=[],trace=[],telemetry=[];let emitted=0,overrides=0;
 const mode=model.calibration_gate?'calibrated research candidate':diagnostic?'uncalibrated diagnostic candidate':'actor only: student rejected at calibration';
 print('Kirlia v2 OFFLINE | '+mode+' | seed '+seed+' | '+opp+' (published registration; simulated public actor opponent)');
 try{
  for(let i=0;i<2;i++)bots.push(await actor.start({'bot-side':i?'opponent':'trainer'}));
  while(!b.ended&&trace.length<500){
   const lines=A.publicLines(b),pub=A.board(lines),ph=b.sides.map(s=>s.requestState||''),cs=[null,null];
   for(let i=0;i<2;i++){
    if(!ph[i])continue;const began=performance.now(),deadline=began+3000,legal=arenaLegal(owner,b,i);
    if(ph[i]==='teampreview')cs[i]=A.previewCmd(b,i,pub);
    else if(ph[i]==='switch')cs[i]=A.ruleCmd(b,i,legal,pub);
    else if(ph[i]==='move'){
     const clone=owner.clone(b);let r=null;
     try{
      clone.prng=new owner.sim.PRNG([173,1999,3001,4709]);const first=await bots[i].choose(clone,teams,trace.length,began,legal),anchorMs=performance.now()-began,generic=!!bots[i].journal.at(-1)?.generic_fallback;
      if(!legal.includes(first))throw Error('Actor did not return a native legal recommendation');
      if(i===0&&!generic){const ctx=makePublicContext(clone.sides[i],teams[i],i,lines);r=rank(model,clone.dex,ctx,legal,first,deadline,{diagnostic});}
      if(r&&performance.now()>=deadline)r={...r,choice:first,revised:false,tardy:true,reason:'deadline-final-check'};
      if(r?.revised)overrides++;
      cs[i]=r?.choice??first;telemetry.push({turn:b.turn,revision:trace.length,seat:i,anchor:first,choice:cs[i],generic,anchor_ms:anchorMs,total_ms:performance.now()-began,student:r});
     }finally{clone.destroy();}
    }else throw Error('Unsupported native phase '+ph[i]);
    if(!legal.includes(cs[i]))throw Error('Chosen command outside native menu');
   }
   step(b,cs,ph);trace.push({phase:ph,commands:cs});
   const after=A.publicLines(b);for(const l of after.slice(emitted).filter(l=>/^\|(turn|move|faint|win|tie|switch|cant)\|/.test(l)))print(l);emitted=after.length;
  }
  if(!b.ended)throw Error('Match exceeded phase limit; no completed replay saved');
  const r={schema,complete:true,revision:pin,seed,mode,opponent:opp,registrations_sha256:hash(teams),model_sha256:hash(model),winner:b.winner,turns:b.turn,trace,transcript_sha256:hash(A.publicLines(b)),student_overrides:overrides,telemetry};
  replay(owner,r);return r;
 }finally{await Promise.all(bots.map(q=>q.close()));b.destroy();}
}
async function main(){
 const o=args(process.argv.slice(2));
 if(o.help){console.log('Kirlia v2 offline native practice. No args: play and save, no prompts. --seed 0..65535; --diagnostic: explicitly permit experimental uncalibrated overrides. --replay-last or --verify FILE: independently replay a completed local game. --debrief-last: compare recorded decisions after verifying the whole completed simulation.');return;}
 const owner=A.runtime();
 if(o.verify){const p=[':last',':debrief'].includes(o.verify)?last():o.verify;if(fs.statSync(p).size>2*1024*1024)throw Error('Replay exceeds 2 MiB');const r=JSON.parse(fs.readFileSync(p,'utf8'));if(o.verify===':debrief'){if(!fs.existsSync(weights))throw Error('Matching offline student checkpoint required for debrief');debrief(owner,r,validate(JSON.parse(fs.readFileSync(weights,'utf8'))));return;}const v=replay(owner,r,console.log);console.log('Verified '+v.turns+' turns, '+(v.winner||'tie')+': '+p);return;}
 if(!fs.existsSync(weights))throw Error('No released experimental weights beside this launcher. Check out the complete v2 research branch, including research/shared_student_v2/weights/student.json.');
 const model=validate(JSON.parse(fs.readFileSync(weights,'utf8'))),seed=o.seed??(process.env.KIRLIA_V2_PRACTICE_SEED===undefined?crypto.randomInt(65536):args(['--seed',process.env.KIRLIA_V2_PRACTICE_SEED]).seed),r=await play(owner,model,seed,o.diagnostic,console.log);
 fs.mkdirSync(folder,{recursive:true});const file=path.join(folder,'v2-'+new Date().toISOString().replace(/[-:.]/g,'')+'-'+crypto.randomBytes(5).toString('hex')+'.json');
 fs.writeFileSync(file,JSON.stringify(r)+'\n',{flag:'wx',mode:0o600});console.log('Completed and independently replayed '+r.turns+' turns. Winner: '+(r.winner||'tie')+'. Student revisions: '+r.student_overrides+'. Saved: '+file);
}
module.exports={args,replay,play,last,setup,debrief};
if(require.main===module)main().catch(e=>{console.error('Kirlia v2 offline: '+e.message);process.exitCode=1;});
