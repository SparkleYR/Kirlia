'use strict';
// Offline paired full games. Four controllers are compared under the same
// ceiling on simulated choose() calls, not an equal number of CPU cycles.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {owner,sim,dex,ours,step,independent,realCommand,withoutActor,analyzeLive,rankPairs}=require('./strategy_eval.cjs');
const {loadPanel,FIXTURE}=require('./bench_panel.cjs');
const {buildView}=require('./bench_public_view.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const manual=require('../src/python/kirlia/simulator/manual-policy.cjs');
const {extractChannelMessages}=require('../out/engine/md/upstream/dist/sim/battle.js');
const ARMS=['actor','search-only','combined','independent'],BUDGET=8192;
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const BASE='a3ee7d64d377d94a4fff1d94ed990c05056df3db';
const modelFiles=['src/python/kirlia/simulator/live-model.cjs', 'src/python/kirlia/simulator/manual-policy.cjs', 'src/python/kirlia/simulator/md_actions.cjs', 'src/python/kirlia/simulator/md_policy.cjs', 'src/python/kirlia/resources/md-manual-actor.json', 'src/python/kirlia/resources/md-field.json.gz', 'src/python/kirlia/resources/md-preview.json'];
const FROZEN_ENGINE='dcb724553d09b803416bdb8903a49225fc56e4efa35f36464e614ba4ffbed4d2';
const engineHash=hash(Buffer.concat(modelFiles.map(f=>fs.readFileSync(path.join(__dirname,'..',f)))));
function details(b,cmd){
 return cmd.split(',').flatMap((c,i)=>{
  const f=c.trim().split(' '),s=b.p1,m=s.active[i];if(!m||f[0]==='pass')return [];
  if(f[0]==='switch')return [{kind:'switch',actor:m.species.id,switch_to:s.pokemon[+f[1]-1].species.id}];
  if(f[0]!=='move')return [];
  const loc=/^-?\d+$/.test(f[2])?+f[2]:0;
  return [{actor:m.species.id,move:m.moveSlots[+f[1]-1].id,mega:f.find(x=>x.startsWith('mega')),
    target:loc?(loc>0?b.p2:b.p1).active[Math.abs(loc)-1]?.species.id:null,target_side:loc<0?'ally':'foe'}];
 });
}
function pick(view,arm,maxChoose=BUDGET){
 const start=performance.now(),prototype=sim.Battle.prototype,old=prototype.choose;
 const limit=Error('equal simulated decision ceiling');let nodes=0;
 prototype.choose=function(...args){if(++nodes>maxChoose)throw limit;return old.apply(this,args)};
 try{
  const {scenario,ledger}=view;
  if(arm==='combined'||arm==='search-only'){
   // depth=1 is the production short-clock mode. Preserve manual tactical
   // screening on the search-only arm while disabling the actor.
   const result=(arm==='combined'?analyzeLive:withoutActor)(owner,{scenarios:[scenario],ledger,depth:1});
   const row=result.recommendations[0];if(!row)throw Error('no joint recommendation');
   return {actions:row.actions,nodes,ms:performance.now()-start,policy:result.policy?.active??false};
  }
  const b=createPosition(owner,scenario,ledger);
  try{
   let cmd;
   if(arm==='actor'){
    const weights=manual.actionWeights(owner,b,owner.legal(b,0),ledger);
    cmd=[...weights].sort((a,c)=>c[1]-a[1]||a[0].localeCompare(c[0]))[0][0];
   }else if(arm==='independent')cmd=independent(b,b.p1,{kind:'search'});
   else cmd=rankPairs(b,b.p1,arm).find(x=>owner.legal(b,0).includes(x.choice))?.choice;
   if(!cmd)throw Error('no supported choice');
   return {actions:details(b,cmd),nodes,ms:performance.now()-start};
  }finally{b.destroy()}
 }catch(e){return {error:e===limit?'budget':String(e.message),nodes,ms:performance.now()-start}}
 finally{prototype.choose=old}
}
function play(row,arm,seed,swap,lead,opponent='defensive',budget=BUDGET,recordInput=null,deadlineMs=null){
 const sides=[{name:'Practice',team:structuredClone(ours)},{name:'Reference',team:structuredClone(row.team)}];
 const orders=['1645',lead];if(swap){sides.reverse();orders.reverse()}
 const registered=sides.map(s=>structuredClone(s.team)); // Battle packs its input team in place.
 const ownIndex=Number(swap),ids=registered.map(team=>team.map(m=>sim.toID(m.species)));
 const b=new sim.Battle({formatid:owner.format().id,seed:[187,seed%65536,2109,(seed*1451)%65536],send(){},p1:sides[0],p2:sides[1]});
 const decisions=[],foeErrors={},replacements=[0,0];let censored=false;
 try{
  step(b,orders.map(x=>'team '+x));
  for(let ix=0;!b.ended;ix++){
   if(ix>=128){censored=true;break;}
   const log=extractChannelMessages(b.log.join('\n'),[0])[0];
   const cmds=b.sides.map((s,i)=>{
    if(!s.requestState)return null;
    const legal=owner.legal(b,i);
    // Replacement is deliberately shared, not falsely attributed to any arm.
    if(s.requestState==='switch'){replacements[i]++;return legal[0];}
    const since=performance.now(),view=buildView(dex,s,ids[1-i],log);
    if(recordInput&&i===ownIndex)recordInput({id:[row.id,arm,seed,Number(swap),ix].join(':'),
      ...view,own_team:registered[i],opponent_preview:ids[1-i],seconds_remaining:18});
    const res=pick(view,i===ownIndex?arm:opponent,budget);
    let command=res.actions&&realCommand(s,res.actions);
    // Optional post-hoc deadline discard in *simulation*, not a preemptive
    // live device watchdog. The same fallback and limit apply to both seats.
    if(deadlineMs && performance.now()-since>deadlineMs){res.error='clock';command=legal[0];}
    if(!legal.includes(command)){res.error??='mapped command not legal';command=legal[0]}
    const sample={turn:b.turn,ms:performance.now()-since,compute_ms:res.ms,simulated_choices:res.nodes,choice:command};
    if(res.error)sample.fallback=res.error;
    if(i===ownIndex)decisions.push(sample);else if(res.error)foeErrors[res.error]=(foeErrors[res.error]||0)+1;
    return command;
   });step(b,cmds);
  }
  return {arm,seed,swap,roster:row.id,archetype:row.archetype,split:row.split,opponent,lead,budget,deadline_ms:deadlineMs,
   winner:b.winner||null,score:censored?null:b.winner==='Practice'?1:b.winner==='Reference'?0:.5,
   censored,turn:b.turn,decisions,foeErrors,replacements};
 }finally{b.destroy()}
}
if(require.main===module){
 const opt=n=>{const i=process.argv.indexOf(n);return i===-1?null:process.argv[i+1]};
 const panel=loadPanel(),split=opt('--split')||'development',armChoice=opt('--arms')||ARMS.join(',');
 if(engineHash!==FROZEN_ENGINE&&!process.argv.includes('--allow-revised'))throw Error('Engine differs from frozen baseline. Use --allow-revised for a separate experiment.');
 const deadline=opt('--deadline-ms')===null?null:Number(opt('--deadline-ms'));
 if(deadline!==null&&(!Number.isFinite(deadline)||deadline<=0))throw Error('Invalid simulated deadline');
 const dump=opt('--public-decisions');
 // Optional synthetic public-cutoff records for bench_frozen_bundle.py. Never
 // include opponent sheets, actual damage RNGs, later turns or outcome labels.
 if(dump)fs.writeFileSync(dump,'',{flag:'wx'});
 const recordInput=dump?r=>fs.appendFileSync(dump,JSON.stringify(r)+'\n'):null;
 const rows=panel.rosters.filter(r=>r.split===split&&(!opt('--ids')||opt('--ids').split(',').includes(r.id)));
 const seeds=panel.seeds.slice(0,+(opt('--seeds')||1));if(!rows.length)throw Error('No matching rosters');
 let done=new Set();
 if(opt('--resume'))for(const line of fs.readFileSync(opt('--resume'),'utf8').trim().split('\n').filter(Boolean)){
  const r=JSON.parse(line);
  if((r.deadline_ms??null)!==deadline||r.panel!==hash(fs.readFileSync(FIXTURE))||r.baseline!==BASE||(r.engine_hash||FROZEN_ENGINE)!==engineHash)throw Error('Incompatible resume log');
  if(!r.error)done.add([r.roster,r.arm,r.seed,r.swap].join('/'));
 }
 for(const row of rows)for(const [index,seed] of seeds.entries())for(const swap of [false,true])for(const arm of armChoice.split(',')){
  if(!ARMS.includes(arm))throw Error('Unknown benchmark arm');
  if(done.has([row.id,arm,seed,swap].join('/')))continue;
  const lead=index>=2?'3412':index===1?row.altLead:row.lead;
  const meta={baseline:BASE,engine_hash:engineHash,deadline_ms:deadline,panel:hash(fs.readFileSync(FIXTURE))};
  try{console.log(JSON.stringify({...meta,...play(row,arm,seed,swap,lead,'defensive',BUDGET,recordInput,deadline)}))}
  catch(e){console.log(JSON.stringify({...meta,roster:row.id,split:row.split,arm,seed,swap,error:String(e.stack)}))}
 }
}
module.exports={play,pick,details,BUDGET,ARMS};
