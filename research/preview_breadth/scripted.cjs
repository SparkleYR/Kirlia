'use strict';
// A cheap common public-information move policy for *this experiment*, not a
// promotion or a claim of competitive play strength. Own native request/legal
// choices and own stats are known. Opponent species/HP come from spectator lines.
// No opponent Side, request, ability, move slots, stats, item or submitted choice read.
const A=require('./native.cjs'),{arenaLegal,hasRevivalRequest}=require('../../tools/recovery_menu.cjs'),{id}=require('../preview_plan_race/common.cjs');
const living=x=>x&&x.hp>0&&!x.fainted;
const livePub=x=>x&&!/^0(?:\/| |$)/.test(x.hp);
const frac=x=>{const m=/^(\d+)\/(\d+)/.exec(x?.hp||'');return m?+m[1]/+m[2]:1;};
const guards=new Set(['protect','detect','kingsshield','spikyshield','silktrap','banefulbunker','burningbulwark']),wind=new Set(['tailwind','trickroom','icywind','electroweb']),setup=new Set(['nastyplot','swordsdance','dragondance','calmmind','quiverdance','bulk up','irondefense']);
const styles={balanced:{hit:1,guard:.45,risk:.4,setup:.72,pivot:.55},pressure:{hit:1.2,guard:.2,risk:.15,setup:.55,pivot:.36},control:{hit:.88,guard:.80,risk:.76,setup:.92,pivot:.83},reserve:{hit:.94,guard:.94,risk:.92,setup:.75,pivot:1.17}};
const lim=(x,l,h)=>Math.max(l,Math.min(h,x));
// There is no target/move context during public preview action ranking.
 // Native Blaze/Torrent/Overgrow callbacks may dereference a null move if
 // getStat(Atk|SpA) dispatches ModifyAtk/SpA here. Do not call those events
 // with an invented target or leak true opponent state. Read the known own
 // boosted, unmodified stat; explicitly handle own starter-type modifiers.
 function ownAttack(m,sp,stat,ab,type){
  let att=m.getStat(stat,false,true)+(sp.baseStats[stat]-m.species.baseStats[stat]);
  const starters={blaze:'Fire',torrent:'Water',overgrow:'Grass',swarm:'Bug'};
  if(starters[ab]===type&&m.hp<=m.maxhp/3)att*=1.5;
  return att;
 }

function syntactic(b,s){
 const q=s.activeRequest;if(hasRevivalRequest(s))return null;
 const bench=q.side.pokemon.map((p,i)=>!p.active&&!p.condition.endsWith(' fnt')?'switch '+(i+1):null).filter(Boolean);
 const slots=s.active.map((m,j)=>{
  if(q.forceSwitch)return q.forceSwitch[j]?[...bench,'pass']:['pass'];
  if(!living(m)||m.volatiles.commanding)return ['pass'];
  const r=q.active[j],v=[];
  for(const [i,x] of r.moves.entries())if(!x.disabled){
   const targets=b.actions.targetTypeChoices(x.target)?[-2,-1,1,2].filter(loc=>b.validTargetLoc(loc,m,x.target)):[0];
   const forms=['',...(r.canMegaEvo?[' mega']:[]),...(r.canMegaEvoX?[' megax']:[]),...(r.canMegaEvoY?[' megay']:[])];
   for(const loc of targets)for(const tag of forms)v.push('move '+(i+1)+(loc?' '+loc:'')+tag);
  }
  return v.concat(r.trapped?[]:bench);
 });
 const out=[];
 for(const x of slots[0])for(const y of slots[1]){
  if(x.startsWith('switch ')&&x===y||/mega/.test(x)&&/mega/.test(y))continue;
  if(q.forceSwitch&&[x,y].filter(c=>c.startsWith('switch ')).length!==Math.min(bench.length,q.forceSwitch.filter(Boolean).length))continue;
  out.push(x+', '+y);
 }return out.length?out:null;
}
function validateChoice(owner,b,i,cmd){
 const probe=owner.clone(b),s=probe.sides[i];try{s.clearChoice();return s.choose(cmd)&&s.isChoiceDone();}finally{probe.destroy();}
}
function choose(owner,b,index,kind,random){
 const s=b.sides[index],dex=b.dex,q=s.activeRequest,side=s.id,other='p'+(2-index),pub=A.board(A.publicLines(b)),foes=['a','b'].map(k=>pub.active[other+k]).filter(livePub),
  legal=syntactic(b,s)||arenaLegal(owner,b,index),z=styles[kind];if(!z)throw Error('Unknown rollout policy');
 const edge=(type,spec)=>dex.getImmunity(type,spec)?2**dex.getEffectiveness(type,spec):0,foeSpec=f=>dex.species.get(f.species);
 const danger=mon=>foes.reduce((sum,f)=>{
    const sp=foeSpec(f),dmg=Math.max(...sp.types.map(t=>edge(t,mon)))*.22*Math.max((sp.baseStats.atk+35)/(mon.baseStats?.def||90),(sp.baseStats.spa+35)/(mon.baseStats?.spd||90));
    return sum+Math.min(1.4,dmg);
  },0);
 const cache=new Map(),foeSpeed=f=>foeSpec(f).baseStats.spe+48;
 const ownSpeed=(m,sp)=>m.getStat('spe')-(m.species.baseStats.spe||0)+(sp.baseStats.spe||0);
 function evaluate(part,j){
   const k=j+'/'+part;if(cache.has(k))return cache.get(k);
   let r={kind:'pass',value:-2};const [cmd,n,...rest]=part.split(' '),m=s.active[j],active=q.active?.[j],ally=s.active[1-j];
   if(cmd==='switch'){
     const v=s.pokemon[+n-1];r={kind:'switch',value:q.forceSwitch?2+.75*v.hp/v.maxhp-z.risk*danger(v.species):z.pivot*(Math.min(1.8,danger(m.species))-danger(v.species))-.50+.35*(v.hp/v.maxhp-m.hp/m.maxhp)+(v.ability==='intimidate'?.18:0)};
   }else if(cmd==='move'&&active){
     const x=dex.moves.get(active.moves[+n-1].id),loc=Number(rest.find(t=>/^-?[12]$/.test(t))||0),mega=rest.find(t=>/^mega/.test(t));
     const sp=mega?dex.species.get(m.canMegaEvo||m.canMegaEvoX||m.canMegaEvoY):m.species,ab=mega?id(sp.abilities[0]):m.ability;
     const risk=danger(sp),health=m.hp/m.maxhp,move=x.id,type=x.type==='Normal'&&ab==='aerilate'?'Flying':x.flags.sound&&ab==='liquidvoice'?'Water':x.type,
       protectedBefore=!!m.volatiles?.stall,meanSpeed=foes.reduce((v,f)=>v+foeSpeed(f),0)/Math.max(foes.length,1);
     const targets=loc>0?[pub.active[other+'ab'[loc-1]]].filter(livePub):loc<0?[]:foes;
     r={kind:'move',move,loc,value:0,mega:!!mega,damage:0};
     if(x.category!=='Status'){
       const phys=x.category==='Physical',stat=phys?'atk':'spa';let power=x.basePower||65;
       if(['dragonenergy','eruption','waterspout'].includes(move))power=150*health;
       if(move==='acrobatics'&&!m.item)power=110;
       const att=ownAttack(m,sp,stat,ab,type);if(phys&&m.status==='brn'&&ab!=='guts')power*=.5;
       if(sp.types.includes(type))power*=1.5;if(x.type==='Normal'&&ab==='aerilate')power*=1.2;
       const weather=b.field.weather;if(type==='Fire'&&weather==='sunnyday'||type==='Water'&&weather==='raindance')power*=1.5;
       if(type==='Water'&&weather==='sunnyday'||type==='Fire'&&weather==='raindance')power*=.5;
       const spread=['allAdjacentFoes','allAdjacent'].includes(x.target)&&targets.length>1;
       const priority=x.priority+(move==='grassyglide'&&b.field.terrain==='grassyterrain'&&m.isGrounded()?1:0);
       for(const f of targets){const fsp=foeSpec(f),def=fsp.baseStats[phys?'def':'spd']+50,est=(.44*power*att/def+2)*edge(type,fsp)*(spread?.75:1)/(fsp.baseStats.hp+100),h=frac(f),fast=priority>0||ownSpeed(m,sp)>foeSpeed(f);
        const damage=Math.min(h,est)*1.2+Number(est>=h)*.58;r.damage+=damage;
        r.value+=z.hit*damage*(fast?1:1-z.risk*Math.min(.7,risk*(1-health)*.4));
        if(est>0&&priority>0)r.value+=.19+Number(est>=h)*.35;}
       if(loc<0)r.value=-2;
       if(x.target==='allAdjacent'&&living(ally))r.value-=.6*edge(type,ally.species);
       r.value*=x.accuracy===true?1:(x.accuracy||100)/100;
       if(move==='fakeout')r.value=!m.activeMoveActions&&targets.some(f=>!foeSpec(f).types.includes('Ghost'))&&targets.length?.85+z.setup*.18:-4;
       if(move==='firstimpression'&&m.activeMoveActions)r.value=-5;
       if(x.recoil)r.value-=z.risk*(health<.35?.4:.12);
       if(x.selfSwitch)r.value+=z.pivot*.16;
     }else if(guards.has(move)){
       r.value=protectedBefore?-1.4:living(ally)?z.guard*risk*(1-health*.4):-.4;
     }else if(move==='tailwind'){
       r.value=s.sideConditions.tailwind?-4:z.setup*(ownSpeed(m,sp)<meanSpeed||living(ally)&&ally.getStat('spe')<meanSpeed?1.3:.35);
     }else if(move==='trickroom'){
       r.value=b.field.pseudoWeather.trickroom?-1.2:z.setup*(ownSpeed(m,sp)<meanSpeed&&living(ally)&&ally.getStat('spe')<meanSpeed?1.4:.3);
     }else if(move==='partingshot')r.value=z.pivot*risk;
     else if(move==='haze')r.value=.03; // no private boost assumptions
     else if(x.heal)r.value=(1-health)*z.guard*1.5;
     else if(setup.has(move))r.value=z.setup*(health>.65&&!Object.values(m.boosts).some(a=>a>=2)?.9:.02);
     else if(['helpinghand','followme','ragepowder','wideguard'].includes(move))r.value=living(ally)?z.setup*.57:-2;
     else if(['reflect','lightscreen','auroraveil'].includes(move))r.value=s.sideConditions[move]?-.5:z.setup*.76;
     else if(x.status)r.value=z.setup*.64*(x.accuracy===true?1:(x.accuracy||100)/100);
     else r.value=.07;
     if(mega)r.value+=.21;
   }
   cache.set(k,r);return r;
 }
 const rows=legal.map(cmd=>{
  const [a,c]=cmd.split(', ').map(evaluate),v=a.value+(c?.value||0);
  let score=v;if(c?.kind==='move'&&a.kind==='move'){
   if(guards.has(a.move)&&guards.has(c.move))score-=.9;
   if(a.move==='fakeout'&&c.move==='fakeout'&&a.loc===c.loc)score-=1.8;
   if(a.loc>0&&a.loc===c.loc&&a.damage>0&&c.damage>0)score+=Math.min(.18,Math.min(a.damage,c.damage)*.16);
   if(a.move==='helpinghand'&&c.damage>0||c.move==='helpinghand'&&a.damage>0)score+=.21;
   if(wind.has(a.move)&&wind.has(c.move))score-=.25;
  }return {cmd,score:score+random()*.075};
 });rows.sort((a,b)=>b.score-a.score||a.cmd.localeCompare(b.cmd));for(const row of rows.slice(0,5))if(validateChoice(owner,b,index,row.cmd))return row.cmd;const exact=new Set(arenaLegal(owner,b,index));return rows.find(r=>exact.has(r.cmd))?.cmd||[...exact][0];
}
module.exports={choose,ownAttack};
