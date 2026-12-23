'use strict';
// Experimental offline verification after the unmodified lean search.
// The deadline owner sees earlier incumbents; incomplete matrices never publish.
const {runPolicy:lean,usable,replies}=require('./practice_reply_search.cjs');
const {owner,sim,realCommand,rankPairs}=require('./strategy_eval.cjs');
const {createPosition,value}=require('../src/python/kirlia/simulator/live-model.cjs');
const guard=new Set(['protect','detect','spikyshield','silktrap','burningbulwark','banefulbunker','kingsshield']);
const hp=m=>m.hp/m.maxhp;
function details(b,i,cmd){
 const side=b.sides[i];return cmd.split(',').flatMap((tok,slot)=>{
  const [kind,k,t,...rest]=tok.trim().split(' '),m=side.active[slot];if(kind==='pass'||!m)return [];
  if(kind==='switch')return [{kind,actor:m.species.id,slot,switch_to:side.pokemon[+k-1].species.id}];
  const move=b.dex.moves.get(m.moveSlots[+k-1].id),loc=/^-?\d+$/.test(t)?+t:0,target=loc?(loc<0?side:side.foe).active[Math.abs(loc)-1]:null;
  return [{actor:m.species.id,slot,move:move.id,target:target?.species.id||null,target_side:loc<0?'ally':loc>0?'foe':null,mega:[t,...rest].find(x=>x?.startsWith('mega'))||null}];
 });
}
function priority(b,mon,move,target){
 if(move.category==='Status'||move.id==='fakeout'&&mon.activeMoveActions!==0)return false;
 if(!(move.priority>0||move.id==='grassyglide'&&b.field.terrain==='grassyterrain'&&mon.isGrounded()))return false;
 if(!target||!b.dex.getImmunity(move.type,target)||b.field.terrain==='psychicterrain'&&target.isGrounded())return false;
 return !mon.side.foe.active.some(x=>x&&!x.fainted&&['armortail','dazzling','queenlymajesty'].includes(x.ability));
}
function proposal(b,legal){
 const s=b.p1,fast=[],normal=[];
 for(const c of rankPairs(b,s,'heuristic')){
  if(!legal.has(c.choice))continue;
  const a=details(b,0,c.choice);
  for(const x of a){
   if(x.target_side!=='foe'||!x.move)continue;
   const own=s.active[x.slot],f=s.foe.active.find(m=>m?.species.id===x.target);
   if(!f||hp(own)>.35||hp(f)>.40)continue;
   const move=b.dex.moves.get(x.move);
   if(move.id==='fakeout'||move.category==='Status'||!priority(b,own,move,f))continue;
   const split=a.some(y=>y.slot!==x.slot&&y.move&&y.target_side==='foe'&&y.target!==x.target&&b.dex.moves.get(y.move).category!=='Status');
   (split?fast:normal).push(c.choice);break;
  }
 }
 return [...new Set([fast[0],normal[0]].filter(Boolean))];
}
function portfolio(b,scenario){
 const legal=usable(b,1,scenario),set=new Set(legal),rank=rankPairs(b,b.p2,'heuristic').filter(r=>set.has(r.choice));
 const candidates=rank.map(r=>({c:r.choice,a:details(b,1,r.choice)}));
 const result=[];
 const add=c=>{if(c&&!result.includes(c)&&result.length<5)result.push(c);};
 const low=b.p1.active.filter(m=>m&&!m.fainted).sort((a,z)=>hp(a)-hp(z))[0];
 const foe=b.p2.active.filter(m=>m&&!m.fainted).sort((a,z)=>hp(a)-hp(z))[0];
 const denial=x=>x.move==='fakeout'&&b.p2.active[x.slot].activeMoveActions===0&&x.target===low?.species.id;
 const attacks=x=>x.move&&b.dex.moves.get(x.move).category!=='Status'&&x.target_side!=='ally';
 add(rank[0]?.choice);
 for(const pred of [
  a=>a.some(denial)&&a.some(x=>!denial(x)&&attacks(x)),
  a=>a.some(x=>x.actor===foe?.species.id&&guard.has(x.move))&&a.some(attacks),
  a=>a.some(x=>x.actor===foe?.species.id&&x.kind==='switch')&&a.some(attacks),
  a=>a.some(x=>attacks(x)&&x.target===low?.species.id)&&a.filter(attacks).length===2]){
  add(candidates.find(v=>pred(v.a))?.c);
 }
 for(const c of replies(b,legal,true))add(c);
 return result;
}
function runPolicy(req,arm,emit=()=>{},opts={}){
 const base=lean(req,arm,emit,{...opts,lean:true});
 if(!base.actions||!base.complete||!req.scenarios.length)return base;
 // Cheap, conservative public-state gate; if no endangered attacker can
 // even propose a priority finish, do not hydrate another native world.
 const p=req.ledger?.pokemon||{},low=(g,n)=>Object.values(g||{}).some(x=>x.hp>0&&x.hp<=n&&!x.fainted);
 if(!low(p.own,.35)||!low(p.opponent,.4))return base;
 const cap=opts.maxChoose??8192,proto=sim.Battle.prototype,original=proto.choose,limit=Error('priority verification cap'),roots=[];
 let nodes=base.nodes;
 proto.choose=function(...args){if(nodes>=cap)throw limit;nodes++;opts.onNode?.();return original.apply(this,args);};
 try{
  for(const [i,s] of req.scenarios.entries())roots.push(createPosition(owner,s,req.ledger,i));
  const legal=roots.map((b,i)=>new Set(usable(b,0,req.scenarios[i]))),first=roots[0];
  const baseCmd=realCommand(first.p1,base.actions);
  const choices=[baseCmd,...proposal(first,legal[0])].filter((x,i,a)=>x&&a.indexOf(x)===i).map(cmd=>details(first,0,cmd))
   .map(actions=>({actions,mapped:roots.map(b=>realCommand(b.p1,actions)),vals:[]})).filter(row=>row.mapped.every((x,i)=>legal[i].has(x)));
  if(choices.length<2||choices[0].mapped[0]!==baseCmd)return {...base,nodes};
  for(const [i,b] of roots.entries()){
   const cols=portfolio(b,req.scenarios[i]);if(!cols.length)return {...base,nodes};
   for(const row of choices)for(const reply of cols){
    b.prng=new sim.PRNG([73,i+1,37,811]);const n=owner.advanceBattle(b,[row.mapped[i],reply]);
    try{row.vals.push(value(n,req.scenarios[i].known_four));}finally{n.destroy();}
   }
  }
  const utility=r=>.65*r.vals.reduce((a,x)=>a+x,0)/r.vals.length+.35*Math.min(...r.vals);
  const best=choices.reduce((a,r)=>utility(r)>utility(a)+1e-9?r:a);
  const row={...base,actions:best.actions,nodes,stage:'allocation',verification:{alternatives:choices.length,changed:best!==choices[0],cells:best.vals.length}};
  emit(row);return row;
 }catch(e){if(e!==limit)throw e;return {...base,nodes,reason:'budget',complete:false};}
 finally{proto.choose=original;for(const r of roots)r.destroy();}
}
module.exports={runPolicy,priority,proposal,portfolio,details};
