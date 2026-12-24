'use strict';
// Pinned caches; enumerate all distinct cached registration IDs with a
// registered Whimsicott + both support moves. The negative control carries
// Tailwind but NOT Encore. Bring Whimsicott and two different partners.
const fs=require('node:fs'),zlib=require('node:zlib'),{createHash}=require('node:crypto');
const {game}=require('./practice_survival_trial.cjs'),BASE=require('./recovery_slot_remap_bot.cjs'),TEST=require('./practice_survival_bot.cjs');
const regs=[];
for(const stem of ['recovery-panel','progress-holdout']){
 const file='../tests/fixtures/competitive/md-'+stem+'-v1.json',manifest=require(file),bytes=zlib.gunzipSync(fs.readFileSync(require.resolve(file+'.gz')));
 if(createHash('sha256').update(bytes).digest('hex')!==manifest.sha256)throw Error('Fixture digest mismatch');
 const d=JSON.parse(bytes);for(const r of (d.regs||d.rosters)){
  const i=r.team.findIndex(m=>m.species==='Whimsicott'&&m.moves.includes('Tailwind'));
  if(i<0)continue;
  const record=(manifest.registrations||manifest.rosters).find(x=>x.id===r.id);
  regs.push({...r,index:i,encore:r.team[i].moves.includes('Encore'),event:record.event,source:record.source});
 }
}
const projectionHash=createHash('sha256').update(fs.readFileSync(require.resolve('./recovery_projection.cjs'))).digest('hex');
const ids=regs.map(r=>r.id),seeds=[7147,28397];
const crossedSeeds=[11483,59221];
function design(id,{crossed=false}={}){
 const r=regs.find(z=>z.id===id);if(!r)throw Error('Unknown case '+id);
 const others=r.team.map((m,i)=>i).filter(i=>i!==r.index);
 // Predeclared: move verified Whimsicott to the lead; rotate the registered
 // order of the other five by two for the second seed, without editing sets.
 return (crossed?crossedSeeds:seeds).flatMap((seed,si)=>(crossed?[0,1]:[si]).flatMap(j=>[0,1].flatMap(seat=>{
  const order=['actor','support'];if((ids.indexOf(id)+seat+j+(crossed?si:0))%2)order.reverse();
  const shifted=others.slice(2*j).concat(others.slice(0,2*j));
  const bring=[r.index,...shifted.slice(0,3)].map(x=>1+x).join('');
  return order.map(arm=>({id,seed,seat,bring,arm,encore_sheet:r.encore,...(crossed?{crossed:true,order:j}:{})}));
 })));
}
function summarize(lines,bots,seat){
 const who='p'+(seat+1),counts={own_fake:0,foe_encore:0,foe_encore_locks:0,foe_wind:0};
 for(const l of lines){const [,k,a,m]=l.split('|');if(k==='move'&&a.startsWith(who)&&m==='Fake Out')counts.own_fake++;
  if(k==='move'&&!a.startsWith(who)&&m==='Encore')counts.foe_encore++;
  if(k==='-start'&&a.startsWith(who)&&m==='Encore')counts.foe_encore_locks++;
  if(k==='move'&&!a.startsWith(who)&&m==='Tailwind')counts.foe_wind++;}
 return {counts,opponent_overrides:bots[1-seat].journal.filter(x=>x.encore_opponent_override).length,screens:bots[seat].journal.filter(x=>x.survival).map(x=>({turn:x.turn,...x.survival})),
  reasons:bots[seat].journal.filter(x=>x.survival_exit).map(x=>x.survival_completion||x.survival_exit)};
}
async function main(){
 const [file,...args]=process.argv.slice(2),reactive=args.includes('--reactive'),crossed=args.includes('--crossed'),group=args.filter(a=>a!=='--reactive'&&a!=='--crossed');if(!file||!group.length)throw Error('Usage: output.jsonl '+ids.join(' '));
 const fd=fs.openSync(file,'wx');try{for(const cell of group.flatMap(id=>design(id,{crossed}))){
  const r=regs.find(x=>x.id===cell.id),startControlled=o=>cell.arm==='support'?TEST.start(o,{supportCoverage:true}):BASE.start(o);
  let z;try{z=await game(cell,{startControlled,opponentPaste:r.team,summarize,startOpponent:reactive?require('./practice_support_opponent.cjs').start:null});}catch(e){z={error:String(e.stack)};}
  fs.writeSync(fd,JSON.stringify({...cell,projection_sha256:projectionHash,opponent_policy:reactive?'reactive':'actor',...z})+'\n');fs.fsyncSync(fd);console.log(cell.id,cell.seed,cell.seat,cell.arm,z.score??z.error);
 }}finally{fs.closeSync(fd);}
}
module.exports={design,regs,seeds,summarize};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
