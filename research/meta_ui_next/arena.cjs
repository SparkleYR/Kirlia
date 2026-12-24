'use strict';
// Owned, offline native match only. No path, URL, log, JSON or stream is accepted
// as match state. User input in play mode consists only of native menu choices.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url'),{spawn}=require('node:child_process'),{createInterface}=require('node:readline');
const A=require('../../tools/offline_arena.cjs'),{runPhase,verifyPhase,applyVisibleRequest}=require('./request-boundary/phase.cjs'),{ownRequest}=require('./request-boundary/raw-menu.cjs');
const {render}=require('./page.cjs'),scripted=require('./scripted.cjs'),{choose:chooseEffects}=require('./scripted-effects.cjs'),EffectView=require('./effects-view.cjs');
const {runtime,publicLines,PIN}=require('./runtime.cjs'),{boardState,compactReserve,visibleBoard,policyBoard,consoleBoard}=require('./annotations.cjs');
const {summarize}=require('./marginal_panel.cjs'),{analyzeMarginal}=require('../meta_marginal/extension.cjs');
const ROOT=path.resolve(__dirname,'../..');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function options(args){const o={play:false,open:false,seed:null,paceMs:2400,example:false,commander:false,imprison:false,effects:null,actor:false},seen=new Set();for(let i=0;i<args.length;i++){
 const k=args[i];if(seen.has(k))throw Error('Duplicate option: '+k);seen.add(k);
 if(k==='--play')o.play=true;else if(k==='--open')o.open=true;else if(k==='--garchomp-example')o.example=true;else if(k==='--commander-example')o.commander=true;else if(k==='--imprison-example')o.imprison=true;else if(k==='--protean-example')o.effects='protean';else if(k==='--libero-example')o.effects='libero';else if(k==='--binding-example')o.effects='binding';else if(k==='--experimental-actor')o.actor=true;else if(k==='--help')o.help=true;
 else if(k==='--seed'||k==='--pace-ms'){const x=args[++i];if(!/^\d{1,5}$/.test(x||'')||+x>(k==='--seed'?65535:30000))throw Error('Invalid '+k);o[k==='--seed'?'seed':'paceMs']=+x;}
 else throw Error('Unsupported option: '+k+' (local simulated matches only).');
 }if([o.example,o.commander,o.imprison].filter(Boolean).length+[...seen].filter(k=>['--protean-example','--libero-example','--binding-example'].includes(k)).length>1)throw Error('Choose one teaching exercise.');if((o.imprison||o.effects)&&o.play)throw Error('Directed mechanics exercise is a fixed hands-free demonstration.');return o;}
function battle(owner,teams,seed,nativeSeed=null){return new owner.sim.Battle({formatid:A.FORMAT,seed:nativeSeed?[...nativeSeed]:[591,seed,2111,(seed*1709)%65536],p1:{name:'Student',team:structuredClone(teams[0])},p2:{name:'Opponent',team:structuredClone(teams[1])},send(){}});}
function moments(lines){const events=[];for(const l of lines){const [,k,a,v,t]=l.split('|');const name=x=>x?.split(': ').slice(1).join(': ')||x;
 if(k==='move')events.push(name(a)+' used '+v+(t?' → '+name(t):''));
 if(k==='faint')events.push(name(a)+' fainted.'); if(k==='detailschange')events.push(name(a)+' → '+v.split(',')[0]);
 if(k==='switch'||k==='drag')events.push((a.startsWith('p1')?'Student: ':'Opponent: ')+v.split(',')[0]+' entered.');
 }return events.slice(-3);}
function publicInputs(b,registration){const raw=b.p1.activeRequest;
 const request=raw?.side?.id==='p1'?ownRequest(raw,0):{wait:true};
 if(b.p1.requestState&&request.wait===true&&!raw?.wait)throw Error('Missing current own visible request');
 return {publicLines:publicLines(b),ownRegistration:structuredClone(registration),ownRequest:request,seat:0};
}
function phaseOf(b){return b.ended?'complete':b.p1.requestState||'wait';}
function fixture(owner,seed,example,commander){
 const own=A.team(owner,require('../../src/python/kirlia/resources/md-practice.json').paste);
 if(commander){
  // Exact public 12/06 M-D champion registration; unpublished SP imputed.
  const prior=require('../meta_only/observed-sets.json'),r=require('../meta_only/registration-teams.json').teams.find(x=>x.event==='6b0cca30ada8eea1c94d5c1d'&&x.placing===1);
  const team=r.sets.map(x=>{const m=prior.species[x.family].sets[x.index];return {species:m.species,item:m.item,ability:m.ability,moves:m.moves,nature:m.nature,level:50,evs:m.sp||{hp:32,[owner.sim.Dex.mod('champions').species.get(m.species).baseStats.atk>=owner.sim.Dex.mod('champions').species.get(m.species).baseStats.spa?'atk':'spa']:32,spd:2}};});
  return {teams:[own,A.team(owner,team)],id:'commander-exercise'};
 }
 const panel=require('../shared_slate_holdout/panel.json'),r=example?panel.rosters.find(x=>x.id==='event-05'):panel.rosters[seed%panel.rosters.length];
 return {teams:[own,A.team(owner,r.team)],id:r.id};
}
async function atomic(file,body){const tmp=file+'.'+crypto.randomBytes(4).toString('hex')+'.tmp';await fs.promises.writeFile(tmp,body,{flag:'wx',mode:0o600});
 try{let i=0;for(;;){try{await fs.promises.rename(tmp,file);return;}catch(e){if(!['EPERM','EACCES','EBUSY'].includes(e.code)||++i>=8)throw e;await wait(25*i);}}}finally{await fs.promises.unlink(tmp).catch(()=>{});}}
function openPage(file,print){const u=pathToFileURL(file).href,prog=process.platform==='win32'?'rundll32.exe':process.platform==='darwin'?'open':'xdg-open',
 args=process.platform==='win32'?['url.dll,FileProtocolHandler',u]:[u],p=spawn(prog,args,{detached:true,stdio:'ignore',shell:false});p.on('error',()=>print('Open battle.html manually from: '+file));p.unref();}
function verify(owner,teams,seed,tape,expect,nativeSeed=null){const b=battle(owner,teams,seed,nativeSeed);try{
 for(const row of tape){if(b.ended)throw Error('Replay continued after completion');verifyPhase(b,row,publicLines);}
 if(!b.ended||digest(publicLines(b))!==expect)throw Error('Complete game public replay mismatch');}finally{b.destroy();}}
function makeDir(){const base=path.join(ROOT,'out','meta-practice-next');fs.mkdirSync(base,{recursive:true});return fs.mkdtempSync(path.join(base,'battle-'));}
async function run(o,{ask=async()=>null,print=console.log,dir=makeDir(),onPage=()=>{},analyze=null}={}){
 const page=path.join(dir,'battle.html'),log=path.join(dir,'battle-public.json'),seed=o.seed??crypto.randomInt(65536);
 let rev=0,saw=false,owner=null,eOwner=null,b=null,unavailable=0,controller=null;
 const actorStats={decisions:0,computed:0,fallbacks:0,reasons:{},elapsedMs:[],decisionWallMs:[],effectDecisions:[]};const retryStats={ownUpdates:[0,0],phaseBudgets:[]};const sparring=o.actor?'Experimental frozen move actor':'Basic scripted sparring';
 async function frame(s){const x={...s,sparring,experimentalActor:!!o.actor,revision:rev++,writtenAt:new Date().toISOString()};await atomic(page,render(x));await onPage(x,page);if(!saw){saw=true;print('Offline study page: '+page);if(o.open)openPage(page,print);}}
 try{
  await frame({phase:'initializing',message:'Preparing a new offline M-D match.'});owner=runtime();eOwner=runtime();
  if(owner.runtime.revision!==PIN||eOwner.runtime.revision!==PIN)throw Error('Incorrect M-D simulator revision.');
  if(!analyze)analyze=require('./engine-next.cjs').analyze;
  if(o.actor)controller=new (require('../meta_actor_next/worker-effects-controller.cjs').EffectsController)();
  const exhibit=o.imprison?require('./request-boundary/imprison.cjs').exercise(owner,{mirror:!!o.imprisonMirror,overlap:o.imprisonAbsent!==true,revealed:!!o.imprisonRevealed}):o.effects?require('./effects-example.cjs').exhibit(owner,{kind:o.effects,mirror:!!o.effectsMirror,band:!!o.effectsBand,escape:o.effectsEscape||null}):null;
  const {teams,id}=exhibit||fixture(owner,seed,o.example,o.commander);b=battle(owner,teams,seed,exhibit?.nativeSeed);const transcript=[];
  print('Next mechanics-first practice | '+sparring+' | '+(o.play?'You control the Student seat; enter choices here.':'Both seats are simulated; no input needed.')+(o.example?' | Selected Garchomp-lead exercise.':o.commander?' | Selected Commander-lead exercise.':o.imprison?' | Directed native request-update exercise; opening fixed for teaching.':o.effects?' | Directed public-effects exercise; opening fixed for teaching.':''));
  let pos=0,stopped=false;
  async function assessment(notice=null){
   const inputs=publicInputs(b,teams[0]),lines=inputs.publicLines,pub=A.board(lines),phase=phaseOf(b);
   const {swallowed,pub:declassified}=boardState(owner,lines,teams[0]),board=visibleBoard(declassified,swallowed,phase),events=moments(lines.slice(pos)),context=require('../meta_ui/panels.cjs').context(pub,phase,lines),reserve=phase==='teampreview'?null:compactReserve(owner.sim.Dex.mod('champions'),lines);
   if(phase!=='wait')await frame({phase,turn:b.turn,...board,context,reserve,lastEvents:events,pending:true,message:notice||'Assessing this board. No forecast yet.'});
   let analysis;if(phase==='wait'){analysis={confirmed:['The student has no decision in this phase.'],possible:[],ruledOut:[],unknown:[]};}
   else {try{analysis=analyze({...inputs,owner:eOwner});if(!analysis||typeof analysis!=='object'||typeof analysis.then==='function')throw Error('No engine assessment');}catch(e){unavailable++;analysis={headline:'Analysis unavailable for this state.',unknown:['No claims are made for this phase. The local simulation can continue.']};print('Engine could not assess '+phase+': '+e.message);}}
   let marginal=null;
   if(phase==='move'){try{marginal=summarize(analyzeMarginal({...inputs,owner:eOwner}));}catch(e){print('Ranked marginal context unavailable for this phase: '+e.message);}}
   await frame({phase,turn:b.turn,...board,context,reserve,marginal,analysis,lastEvents:events,...(notice?{message:notice}:{})});pos=lines.length;
  }
  while(!b.ended&&transcript.length<500){
   await assessment();
   if(!o.play&&o.paceMs)await wait(o.paceMs);
   const phase=await runPhase(b,{publicLines,isMetered:(i,ph)=>!!controller&&ph==='move'&&!(i===0&&o.play),
    async onUnavailable({i}){
     retryStats.ownUpdates[i]++;
     if(i===0){
      if(o.play)print('The native game updated your own choice menu. Choose again from the newly offered options.');
      await assessment('Your native choice request changed. The updated own menu is now available.');
     }
     // A private restriction on the opposing actor is not shown as a public
     // event, reason, disabled move, or preview to the student.
    },
    async propose({i,request,legal,retry,remainingMs}){
     const started=performance.now(),lines=publicLines(b),ph=b.sides[i].requestState,{pub,swallowed}=boardState(owner,lines,teams[i],i),clone=owner.clone(b);
     clone.prng=new owner.sim.PRNG([103,181,307,431]);
     try{applyVisibleRequest(clone,i,request);let cmd,chargedMs=0;
      if(exhibit&&retry===0&&exhibit.opening[transcript.length]?.[i])cmd=exhibit.opening[transcript.length][i];
      else if(i===0&&o.play)cmd=await A.human(clone,0,legal,consoleBoard(pub,swallowed),ask,print);
      else if(ph==='teampreview')cmd=o.example&&i===1?'team 6125':o.commander?'team '+(i?'5614':'4516'):scripted.preview(clone,i,pub);
      else if(ph==='switch'||ph==='move'){
       const effects=ph==='move'?EffectView.get(owner,{publicLines:lines,seat:i,ownRegistration:teams[i],ownRequest:request}):null,proof=effects?.proof;
       cmd=chooseEffects(clone,i,legal,policyBoard(pub,swallowed),proof);
       if(controller&&ph==='move'){
        // Spend from the SAME acting-side phase budget, not a fresh 3s after
        // each legitimately restrictive own request. Always compute a visible
        // scripted fallback for this specific refreshed menu first.
        const remaining=Math.floor(remainingMs-(performance.now()-started));
        let d;
        if(remaining<50)d={choice:cmd,status:'fallback',reason:'shared own-request retry budget exhausted',elapsedMs:0};
        else if(effects?.view.withheld)d={choice:cmd,status:'fallback',reason:proof&&!proof.issues.length?'Public binding uncertainty: frozen actor abstains from multiple duration/divisor states':'Public effects reconstruction withheld',elapsedMs:0};
        else d=await controller.choose({owner,b:clone,i,ownTeam:teams[i],publicLines:lines,legal,fallback:cmd,budgetMs:Math.min(3000,remaining)});
        cmd=d.choice;actorStats.decisions++;actorStats.elapsedMs.push(d.elapsedMs);
        if(d.status==='computed')actorStats.computed++;else{actorStats.fallbacks++;actorStats.reasons[d.reason]=(actorStats.reasons[d.reason]||0)+1;}
        chargedMs=performance.now()-started;actorStats.decisionWallMs.push(chargedMs);
        if(effects?.view.withheld||proof?.type.length||proof?.binding.length)actorStats.effectDecisions.push({seat:i,turn:b.turn,typeProofs:proof?.type.length||0,bindingProofs:proof?.binding.length||0,withheld:!!effects?.view.withheld,status:d.status,reason:d.reason,ms:chargedMs});
       }
      }else throw Error('Unknown native phase '+ph);
      if(cmd===null&&i===0&&o.play)return null;
      return {command:cmd,chargedMs};
     }finally{clone.destroy();}
    }});
   retryStats.phaseBudgets.push(phase.budgetRemaining);
   if(phase.stopped){stopped=true;break;}
   transcript.push(phase);
  }
  const lines=publicLines(b),phase=b.ended?'complete':'quit';let exported=false;
  if(b.ended){verify(owner,teams,seed,transcript,digest(lines),exhibit?.nativeSeed);const report={schema:'kirlia-meta-next-public-3',source:'internally generated corrected offline M-D simulation',sparring_policy:o.actor?'experimental-direct-frozen-actor-effects-v3':'basic-scripted-effects-v3',actor_fallbacks:o.actor?actorStats.fallbacks:0,actor_computed:o.actor?actorStats.computed:0,actor_decisions:o.actor?actorStats.decisions:0,native_revision:PIN,complete:true,turns:b.turn,winner:b.winner||'draw',public_transcript_sha256:digest(lines),public_lines:lines};
   await fs.promises.writeFile(log,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});exported=true;print('Verified whole match. Public log: '+log);}
  const msg=b.ended?(b.winner?b.winner+' won.':'The match was drawn.')+' Completed offline simulation.':stopped?'Practice ended before the match finished. No completed log exported.':'Phase limit reached. No completed log exported.';
  await frame({phase,turn:b.turn,message:msg,...visibleBoard(A.board(lines),{},phase),lastEvents:moments(lines.slice(pos)),exported});return {complete:b.ended,turns:b.turn,page,log:exported?log:null,id,seed,frames:rev,unavailable,actorStats,retryStats};
 }catch(e){await frame({phase:'error',message:'Practice unavailable.',analysis:{unknown:[String(e.message).slice(0,500)]}}).catch(()=>{});throw e;}
 finally{b?.destroy();await controller?.close();}
}
async function main(){const o=options(process.argv.slice(2));
 // Hosted launcher smoke uses one owned deterministic fixture and no desktop.
 if(process.env.GITHUB_ACTIONS==='true'&&process.env.KIRLIA_NEXT_LAUNCHER_SMOKE==='1')Object.assign(o,{seed:121,paceMs:0,open:false,commander:true,example:false});
 if(o.help){console.log('node research/meta_ui_next/arena.cjs [--open] [--play] [--experimental-actor] [--seed 0..65535] [--pace-ms 0..30000] [--garchomp-example|--commander-example|--imprison-example|--protean-example|--libero-example|--binding-example]\nNo input source. Starts its own local M-D simulator, writes a passive battle.html and a spectator-only completed log.');return;}
 let rl,iter;async function ask(s){if(!rl){rl=createInterface({input:process.stdin,crlfDelay:Infinity});iter=rl[Symbol.asyncIterator]();}process.stdout.write(s);const z=await iter.next();return z.done?null:z.value;}
 let latest,stopping=false;
 const stop=async()=>{if(stopping)return;stopping=true;try{if(latest)await atomic(latest.page,render({phase:'quit',turn:latest.turn,revision:latest.revision+1,message:'Practice process stopped. No current forecast.'}));}finally{process.exit(130);}};
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
 try{
  const result=await run(o,{ask,onPage:(f,page)=>{latest={page,turn:f.turn,revision:f.revision};}});
  if(process.env.GITHUB_ACTIONS==='true'&&process.env.KIRLIA_NEXT_LAUNCHER_SMOKE==='1')
   console.log('Kirlia local actor diagnostic: '+JSON.stringify(require('./launcher-diagnostic.cjs').aggregate(result.actorStats)));
 }finally{process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);rl?.close();}}
module.exports={options,moments,fixture,publicInputs,run,verify,atomic,phaseOf};
if(require.main===module)main().catch(e=>{console.error('Kirlia offline: '+e.message);process.exitCode=1;});
