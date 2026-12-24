'use strict';
// Held-out sensitivity opponent, not the policy being improved. Never sees a
// competing private sheet. It only attempts Encore after a public opening:
// a target's last observed action was a one-turn disruption or a support move.
const {performance}=require('node:perf_hooks');
const {publicLines,board}=require('./offline_arena.cjs');
const {actions}=require('./recovery_actions.cjs');
const BASE=require('./recovery_slot_remap_bot.cjs');
const bait=new Set(['protect','detect','spikyshield','banefulbunker','kingsshield','silktrap','fakeout','firstimpression','tailwind','wideguard','quickguard']);
const id=s=>(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function opportunities(lines,foe){
 const slot={},rec=pos=>slot[pos];
 for(const l of lines){
  const [,k,who,m]=l.split('|'),p=who?.match(/^(p[12][ab]):/)?.[1];if(!p||!p.startsWith(foe))continue;
  if(['switch','drag','replace'].includes(k))slot[p]={species:id(m.split(',')[0]),last:null,encore:false};
  if(k==='swap'&&/^[01]$/.test(m)){const q=foe+'ab'[+m];[slot[p],slot[q]]=[slot[q],slot[p]];}
  if(!rec(p))continue;
  if(['detailschange','-formechange'].includes(k))rec(p).species=id(m.split(',')[0]);
  if(k==='move'&&!l.includes('|[from]'))rec(p).last=id(m);
  if(k==='faint')delete slot[p];
  if(['-start','-end'].includes(k)&&id(m)==='encore')rec(p).encore=k==='-start';
 }
 return new Set(Object.values(slot).filter(m=>m&&!m.encore&&bait.has(m.last)).map(m=>m.species));
}
function offer(b,i,legal,base,deadline){
 const s=b.sides[i],j=s.activeRequest.active?.findIndex(m=>m?.moves.some(x=>x.id==='encore'&&!x.disabled&&x.pp!==0));if(j==null||j<0||performance.now()>=deadline)return null;
 const lines=publicLines(b),foe='p'+(2-i),targets=opportunities(lines,foe);
 if(!targets.size)return null;
 const pub=board(lines),initial=base.split(', ');if(initial.length!==2)return null;
 const fake=initial[1-j],partner=t=>t.split(', ')[1-j]===fake;
 for(const c of legal){
  if(performance.now()>=deadline)return null;
  if(!partner(c))continue;
  const a=actions(s,c,pub)?.find(m=>m.slot===j);
  if(!a||a.move!=='encore'||a.target_side!=='foe'||!targets.has(a.target))continue;
  if(s.active[j]?.hasAbility('prankster')&&b.dex.species.get(a.target).types.includes('Dark'))continue;
  return c;
 }
 return null;
}
async function start(o){
 const base=await BASE.start(o),choose=base.choose.bind(base);
 base.choose=async(b,team,rev,started,legal)=>{
  const incumbent=await choose(b,team,rev,started,legal),row=base.journal.at(-1);
  const deadline=started+3000,cut=deadline-20;
  const c=!row.generic_fallback&&performance.now()<cut?offer(b,base.i,legal,incumbent,cut):null;
  const valid=c&&performance.now()<cut;
  row.final_ms=performance.now()-started;row.expired||=row.final_ms>=3000;
  row.encore_opponent_override=Boolean(valid&&c!==incumbent);
  return valid?c:incumbent;
 };
 return base;
}
module.exports={opportunities,offer,start};
