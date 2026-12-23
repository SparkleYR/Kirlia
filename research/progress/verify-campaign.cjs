'use strict';
// Rebuild every recorded native battle from frozen starting sets + submitted
// commands, without starting a planner or relying on its assessment.
const fs=require('node:fs'), path=require('node:path'), z=require('node:zlib'), crypto=require('node:crypto');
const {owner,sim,ours,step}=require('../../tools/strategy_eval.cjs');
const {arenaLegal}=require('../../tools/recovery_menu.cjs');
const {publicLines,board,ruleCmd}=require('../../tools/offline_arena.cjs');
const p=path.resolve(__dirname,'../../tests/fixtures/competitive/md-progress-holdout-v1');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
function verify(header,matches){
 const bytes=z.gunzipSync(fs.readFileSync(p+'.json.gz'));
 if(sha(bytes)!==header.panel_sha||sha(bytes)!==require(p+'.json').sha256)throw Error('Panel digest mismatch');
 const teams=new Map(JSON.parse(bytes).regs.map(r=>[r.id,r.team]));
 const k=r=>[r.id,r.seed,r.seat,r.ref,r.arm,r.lead,r.ours,r.shard].join('|');
 const cells=new Set(header.grid.map(k)),seen=new Set(),subsets={};
 const add=(arm,condition,won,n,repeat)=>{
  const bucket=(subsets[condition]??={});const a=(bucket[arm]??={games:0,wins:0,active_decisions:0,repeated_protect_commands:0});
  if(n){a.games++;a.wins+=Number(won);a.active_decisions+=n;a.repeated_protect_commands+=repeat;}
 };
 if(cells.size!==128||matches.length!==128)throw Error('Incomplete campaign');
 for(const r of matches){
  if(seen.has(k(r))||!cells.has(k(r)))throw Error('Unexpected/duplicate cell');seen.add(k(r));
  const trainer=r.seat-1,reg=trainer?[teams.get(r.id),ours]:[ours,teams.get(r.id)];
  const b=new sim.Battle({formatid:owner.format().id,seed:[525,r.seed,733,(r.seed*419)%65536],send(){},
   p1:{name:trainer===0?'Practice':'Reference',team:structuredClone(reg[0])},p2:{name:trainer===1?'Practice':'Reference',team:structuredClone(reg[1])}});
  const counts=[0,0],hazards={commander:0,snow:0},repeat={commander:0,snow:0},lastGuard=new Map();let switches=0;
  try{
   for(let rev=0;rev<r.requests;rev++){
    if(b.ended)throw Error('Commands after game end');const cmds=[null,null];let sw=false;
    for(const [i,s] of b.sides.entries()){
     if(!s.requestState)continue;
     const legal=arenaLegal(owner,b,i);
     if(s.requestState==='teampreview')cmds[i]='team '+(i===trainer?r.ours:r.lead);
     else if(s.requestState==='switch'){cmds[i]=ruleCmd(b,i,legal,board(publicLines(b)));sw=true;}
     else if(s.requestState==='move'){
      const d=(i===trainer?r.decisions:r.reference)[counts[i]++];
      if(!d||d.revision!==rev||sha(JSON.stringify({rev,public:publicLines(b),own:s.activeRequest,legal:[...legal].sort()}))!==d.context)throw Error('Saved choice/state mismatch');
      cmds[i]=d.choice;
      if(i===trainer){
       const conditions={commander:b.sides[1-i].active.some(m=>m&&!m.fainted&&m.volatiles?.commanding),
        snow:b.field.weather==='snowscape'};
       const picks=d.choice.split(',').map(v=>v.trim());
       for(const [name,on] of Object.entries(conditions))if(on)hazards[name]++;
       for(const [slot,mon] of s.active.entries()){
        if(!mon||mon.fainted)continue;
        const n=/^move ([1-4])(?: |$)/.exec(picks[slot]||'');const move=n&&s.activeRequest.active?.[slot]?.moves?.[+n[1]-1]?.id;
        if(move==='protect'){
         if(lastGuard.get(mon)===b.turn-1)for(const [name,on] of Object.entries(conditions))if(on)repeat[name]++;
         lastGuard.set(mon,b.turn);
        }
       }
      }
     }else throw Error('Unknown native request');
     if(!legal.includes(cmds[i]))throw Error('Saved action is not legal');
    }
    switches+=Number(sw);step(b,cmds);
   }
   if(!b.ended||(b.winner||'draw')!==r.winner||b.turn!==r.turns||sha(JSON.stringify(publicLines(b)))!==r.transcript_sha||switches!==r.replacements||counts[trainer]!==r.decisions.length||counts[1-trainer]!==r.reference.length)throw Error('Terminal mismatch');
   for(const condition of Object.keys(hazards))add(r.arm,condition,r.winner==='Practice',hazards[condition],repeat[condition]);
  }finally{b.destroy();}
 }
 return {verified:seen.size,details:'All stored command contexts, phase counts, winner and complete transcript digests reproduced on the pinned native simulator. Conditions checked before the trainer move request. Counts Protect strict move selections on successive turns by the same native creature, not necessarily executions, and not proof any guard was mistaken.',subsets};
}
if(require.main===module){const x=JSON.parse(z.gunzipSync(fs.readFileSync(process.argv[2])));console.log(JSON.stringify(verify(x.header,x.rows),null,2));}
module.exports={verify};
