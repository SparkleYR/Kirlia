'use strict';
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path'),{createHash}=require('node:crypto');
const {owner,sim,ours,step}=require('../../tools/strategy_eval.cjs'),{menu,policy,rollout,utility}=require('./evaluate.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
function analyze(dir,shard,mod){
 const raw=fs.readFileSync(path.join(dir,'dev-evidence.json.gz')),pb=fs.readFileSync(path.join(dir,'panel.json')),games=JSON.parse(z.gunzipSync(raw)),panel=JSON.parse(pb),slots=new Set(),rows=[];
 for(const [j,g] of games.entries()){
  const c=g.c,slot=c.r+'/'+c.seat;if(c.arm!=='racer'||slots.has(slot)||(2*c.r+c.seat)%mod!==shard)continue;
  const eligible=g.decisions.filter(d=>d.focal&&d.racer?.completed&&d.racer?.slate?.length>1);if(!eligible.length)continue;
  const t=panel.rosters[c.r].team,reg=c.seat?[t,ours]:[ours,t],b=new sim.Battle({formatid:owner.format().id,seed:[381,c.seed,1903,c.seed*787%65536],send(){},p1:{name:c.seat?'Reference':'Practice',team:structuredClone(reg[0])},p2:{name:c.seat?'Practice':'Reference',team:structuredClone(reg[1])}});
  try{
  for(const [i,s] of g.steps.entries()){
   const at=eligible.find(d=>d.step===i);
   if(at){
    const legal=menu(b,c.seat).sort();
    if(legal.length>=2&&legal.length<=20){
     const anchor=at.racer.raw_anchor,slate=at.racer.slate;if(!legal.includes(anchor)||!slate.every(v=>legal.includes(v)))throw Error('journal slate cannot be independently mapped');
     const cells=[];for(const [stage,sd] of [['nominate',[60943,61357]],['check',[65413,1091]]])for(const style of ['aggressive','defensive'])for(const seed of sd){const opp=policy(b,1-c.seat,style);cells.push({stage,style,seed,opp,values:legal.map(cmd=>rollout(b,cmd,opp,seed,style,40,c.seat))});}
     const summary=legal.map((cmd,k)=>({cmd,nominate:utility(cells.filter(x=>x.stage==='nominate').map(x=>x.values[k])),check:utility(cells.filter(x=>x.stage==='check').map(x=>x.values[k]))}));
     const choose=arr=>arr.filter(q=>q.nominate[1]===q.nominate[2]).sort((a,b)=>b.nominate[0]-a.nominate[0]||Number(b.cmd===anchor)-Number(a.cmd===anchor)||a.cmd.localeCompare(b.cmd))[0]?.cmd;
     rows.push({slot,j,i,turn:b.turn,c,anchor,slate,racer:at.choice,complete:true,n:legal.length,fullMenu:summary,rankedFull:choose(summary),rankedSlate:choose(summary.filter(q=>slate.includes(q.cmd))),cells});slots.add(slot);break;
    }
   }
   step(b,s.cmds);
  }
  }finally{b.destroy();}
 }
 return {inputs:{games:sha(raw),panel:sha(pb)},shard,mod,rows};
}
if(require.main===module){const [dir,dest,shard='0',mod='1']=process.argv.slice(2),out=analyze(dir,+shard,+mod);fs.writeFileSync(dest,JSON.stringify(out)+'\n',{flag:'wx'});console.log(out.rows.length,'boards');}
