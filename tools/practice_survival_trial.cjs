'use strict';
// First-attempt paired battles. Only harness code sees the ground truth to
// drive and verify the match. Both policies receive identical public boundary.
const fs=require('node:fs'),crypto=require('node:crypto'),zlib=require('node:zlib');
const {performance}=require('node:perf_hooks');
const {team,FORMAT,board,publicLines,previewCmd,ruleCmd}=require('./offline_arena.cjs');
const {arenaLegal}=require('./recovery_menu.cjs'),{owner,sim}=require('./strategy_eval.cjs');
const BASE=require('./recovery_slot_remap_bot.cjs'),TEST=require('./practice_survival_bot.cjs');
const manifest=require('../tests/fixtures/competitive/md-recovery-panel-v1.json');
const raw=zlib.gunzipSync(fs.readFileSync(require.resolve('../tests/fixtures/competitive/md-recovery-panel-v1.json.gz')));
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
if(digest(raw)!==manifest.sha256)throw Error('Unexpected tournament roster bytes');
const reg=new Map(JSON.parse(raw).rosters.map(r=>[r.id,r.team]));
const pool=['recovery-screens','recovery-sand','recovery-redirection','recovery-priority','recovery-setup','recovery-defense'];
const seeds=[57829,59141];
function design(id){if(!pool.includes(id))throw Error('Expected a registered case: '+pool.join(', ')+'');
 return seeds.flatMap((seed,j)=>[0,1].flatMap(seat=>{
  let order=['actor','survival'];if((pool.indexOf(id)+seat+j)%2)order.reverse();
  return order.map(arm=>({id,seed,seat,arm,bring:j?'1256':null}));}));}
async function game({id,seed,seat,arm,bring},{opponentPaste=reg.get(id),startControlled=null,summarize=null,startOpponent=null}={}){
 const own=team(owner,require('../src/python/kirlia/resources/md-practice.json').paste),opp=team(owner,opponentPaste);
 const names=seat?['opponent','practice']:['practice','opponent'],teams=seat?[opp,own]:[own,opp];
 const make=()=>new sim.Battle({formatid:FORMAT,seed:[9347,seed,13,(seed*419)%65536],send(){},
  p1:{name:names[0],team:structuredClone(teams[0])},p2:{name:names[1],team:structuredClone(teams[1])}});
 const bots=[],b=make(),steps=[],early=[],t=performance.now(),cpu=process.cpuUsage();
 const apply=(battle,cmds)=>{const pending=battle.sides.map(s=>!!s.requestState);
  for(let i=0;i<2;i++)if(pending[i]&&!battle.choose(battle.sides[i].id,cmds[i]))throw Error('Native command rejected');};
 try{
  for(let i=0;i<2;i++){const challenger=i===seat&&arm==='survival',opt={'bot-side':i?'opponent':'trainer',actor:!challenger,'survival-challenger':challenger};
   bots.push(await (i===seat&&startControlled?startControlled(opt):i!==seat&&startOpponent?startOpponent(opt):(challenger?TEST:BASE).start(opt)));}
  for(let n=0;!b.ended&&n<256;n++){
   const pub=board(publicLines(b)),pair=[];
   for(let i=0;i<2;i++){
    const start=performance.now(),s=b.sides[i],phase=s.requestState;
    if(!phase){pair.push(null);continue;}
    const legal=arenaLegal(owner,b,i);
    const c=phase==='teampreview'?(i!==seat&&bring?'team '+bring:previewCmd(b,i,pub)):
     phase==='move'?await bots[i].choose(b,teams,n,start,legal):ruleCmd(b,i,legal,pub);
    if(!legal.includes(c))throw Error('Illegal mapped command');pair.push(c);
    if(i===seat&&phase==='move'&&b.turn<=3)early.push({turn:b.turn,cmd:c});
   }apply(b,pair);steps.push(pair);
  }
  if(!b.ended)throw Error('Unfinished game');
  const protocol=publicLines(b),hash=digest(JSON.stringify(protocol)),check=make();try{
   for(const row of steps)apply(check,row);
   if(!check.ended||check.winner!==b.winner||digest(JSON.stringify(publicLines(check)))!==hash)throw Error('Replay mismatch');
  }finally{check.destroy();}
  const faints={};let turn=0;for(const l of protocol){const [,k,w]=l.split('|');if(k==='turn')turn=+w;
   if(k==='faint'&&turn<=3){const f=faints[turn]||=[0,0];f[w.startsWith('p'+(seat+1))?0:1]++;}}
  const usage=process.cpuUsage(cpu),tele=n=>bots[n].journal.map(d=>({first:d.first_valid_ms,final:d.final_ms,calls:d.native_calls,fall:d.generic_fallback,
   expired:d.expired,changed:d.changed_from_actor,base_risk:d.survival?.baseline_unanswered_double,comparison:d.survival?.tested,threat:d.survival?.threat,
   entry:d.survival?.entry_review,v_exit:d.survival_exit,v_reason:d.survival_completion,v_timeout:d.survival_timeout,v_calls:d.survival_calls,exit:d.actor_exit,reason:d.actor_completion,turn:d.turn}));
  return {score:b.winner==='practice'?1:b.winner==='opponent'?0:.5,turns:b.turn,hash,early,faints,ms:performance.now()-t,cpu_ms:(usage.user+usage.system)/1000,
   replay:true,policy:tele(seat),opponent:tele(1-seat),...(summarize?{study:summarize(protocol,bots,seat)}:{})};
 }finally{b.destroy();await Promise.all(bots.map(bot=>bot.close()));}
}
async function main(){const [id,file]=process.argv.slice(2);const rows=design(id),fd=fs.openSync(file,'wx');try{for(const cell of rows){
 let r;try{r=await game(cell);}catch(e){r={error:String(e.stack)};}
 fs.writeSync(fd,JSON.stringify({...cell,...r})+'\n');fs.fsyncSync(fd);console.log(cell.id,cell.seed,cell.seat,cell.arm,r.score??r.error);
 }}finally{fs.closeSync(fd);}}
module.exports={design,game,pool};if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
