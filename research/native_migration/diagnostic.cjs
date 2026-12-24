'use strict';
// Independently constructed legal native synthetic matches with controlled
// random roll endpoints. No external battle, advisor, or unauthorized input.
const assert=require('node:assert/strict'),{load,OLD,CANDIDATE,FORMAT}=require('./runtime.cjs');
const ID=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const m=(species,ability,nature,moves,item='',evs={hp:2,spa:32,spe:32})=>({species,ability,nature,moves,item,evs,level:50});
const primer=m('Primarina','Liquid Voice','Modest',['Hyper Voice','Moonblast','Protect']);
const chomp=m('Garchomp','Rough Skin','Jolly',['Rock Slide','Earthquake','Dragon Claw','Protect'],'',{hp:2,atk:32,spe:32});
const heat=m('Heatran','Flash Fire','Timid',['Heat Wave','Earth Power','Protect']);
const dragon=m('Regidrago','Dragon’s Maw','Timid',['Dragon Energy','Dragon Pulse','Protect']);dragon.ability="Dragon's Maw";
const host=m('Dondozo','Unaware','Relaxed',['Body Press','Order Up','Protect','Rest'],'',{hp:32,def:16,spd:18});
const fish=m('Tatsugiri','Commander','Timid',['Protect','Muddy Water','Draco Meteor']);
const filler=[
 m('Incineroar','Intimidate','Careful',['Protect','Parting Shot'],'',{hp:32,def:2,spd:32}),
 m('Rillaboom','Grassy Surge','Adamant',['Protect','Wood Hammer'],'',{hp:32,atk:32,spe:2}),
 m('Sneasler','Unburden','Jolly',['Protect','Close Combat'],'',{hp:2,atk:32,spe:32}),
 m('Sylveon','Pixilate','Calm',['Protect','Hyper Voice'],'',{hp:32,spd:32,spa:2}),
 m('Milotic','Competitive','Bold',['Protect','Recover'],'',{hp:32,def:32,spd:2}),
 m('Gengar','Cursed Body','Timid',['Protect','Shadow Ball'],'',{hp:2,spa:32,spe:32})
];
const support=m('Vaporeon','Water Absorb','Bold',['Protect','Wish'],'',{hp:32,def:32,spd:2});
const second=m('Milotic','Competitive','Calm',['Recover','Protect'],'',{hp:32,spd:32,def:2});
const slots=b=>b.sides.map(side=>side.active.map(p=>p&&{species:p.species.id,hp:p.hp,maxhp:p.maxhp,boosts:{...p.boosts},swallowed:!!p.volatiles.commanding,fainted:p.fainted}));
function full(a,b){return [structuredClone(a),structuredClone(b),...filler.filter(x=>![a.species,b.species].includes(x.species)).slice(0,4).map(x=>structuredClone(x))];}
function choose(b,commands){const req=b.sides.map(s=>s.requestState);for(let i=0;i<2;i++)if(req[i])assert.ok(b.choose(b.sides[i].id,commands[i]),JSON.stringify({i,command:commands[i],error:b.sides[i].choice.error}));}
function setup(owner,teams,seed=[299,41,72,892]){
 for(const team of teams){const v=owner.team(team);assert.ok(v.valid,JSON.stringify(v.problems));}
 const sim=owner.sim,b=new sim.Battle({formatid:FORMAT,seed,send(){},p1:{name:'P1',team:structuredClone(teams[0])},p2:{name:'P2',team:structuredClone(teams[1])}});
 choose(b,['team 1234','team 1234']);return b;
}
function move(b,side,slot,which,target){const req=b.sides[side].activeRequest.active?.[slot];assert.ok(req,JSON.stringify({side,slot,which}));const n=req.moves.findIndex(m=>m.id===ID(which));assert.ok(n>=0,which);return 'move '+(n+1)+(target===undefined?'':' '+target);}
function ko(b,members){for(const x of members)if(x&&!x.fainted)x.faint();b.resolveFaints();}
// Fixed maximum damage roll, no low-probability secondary/critical, successful
// accuracy. Native mechanics still perform target selection, spread modifier,
// type, power, boosts, damage rounding, PP, and phase transitions.
function deterministic(b,roll=0){b.randomizer=d=>Math.floor(d*(100-roll)/100);b.randomChance=(n,d)=>n>=d/2;}
function log(b){return b.log.filter(l=>l.startsWith('|move|')||l.startsWith('|-miss|')||l.startsWith('|faint|')||l.startsWith('|-boost|')||l.startsWith('|-damage|')||l.startsWith('|-sidestart|')||l.startsWith('|-fieldstart|'));}
function attack(owner,attacker,which,{kind='linked',seat=0,ownAlly=true,target,roll=0,seed=[299,41,72,892]}={}){
 const teams=[full(attacker,support),full(host,kind.startsWith('two')?second:fish)];if(seat)teams.reverse();
 const b=setup(owner,teams,seed),foe=1-seat,side=b.sides[foe],ours=b.sides[seat],h=side.active[0],t=side.active[1];
 try{
  if(kind.startsWith('two')){
   assert.ok(!t.volatiles.commanding);
   b.boost({atk:2,def:2,spa:2,spd:2,spe:2},h);
  }else{
   assert.ok(t.volatiles.commanding);
   for(const s of ['atk','def','spa','spd','spe'])assert.equal(h.boosts[s],2);
   if(kind==='solo'){ko(b,[t,...side.pokemon.filter(x=>!x.isActive)]);b.makeRequest('move');}
  }
  if(!ownAlly){ko(b,[ours.active[1],...ours.pokemon.filter(x=>!x.isActive)]);b.makeRequest('move');}
  const before=slots(b),hits=[],original=b.actions.getDamage;
  b.actions.getDamage=function(src,dst,mv,...args){
   const val=original.call(this,src,dst,mv,...args),id=typeof mv==='string'?ID(mv):mv?.id;
   if(src===ours.active[0]&&id===ID(which)&&typeof val==='number')hits.push({target:dst.species.id,damage:val,spreadHit:!!mv.spreadHit});
   return val;
  };
  deterministic(b,roll);
  const cmds=[];
  cmds[seat]=move(b,seat,0,which,target)+', '+(ownAlly?move(b,seat,1,'Protect'):'pass');
  cmds[foe]=move(b,foe,0,'Body Press',ownAlly?2:1)+', '+(kind.startsWith('two')?move(b,foe,1,kind==='twoProtect'?'Protect':'Recover'):'pass');
  for(let i=0;i<2;i++)assert.ok(owner.legal(b,i).includes(cmds[i]),JSON.stringify({cmd:cmds[i],legal:owner.legal(b,i)}));
  choose(b,cmds);b.actions.getDamage=original;
  const after=slots(b),hostHit=hits.find(x=>x.target==='dondozo');assert.ok(hostHit,JSON.stringify({cmds,hits,log:log(b)}));
  return {which,seat,kind,ownAlly,target:target??null,roll,host:hostHit.damage,spread:hostHit.spreadHit,loss:before[foe][0].hp-after[foe][0].hp,partnerLoss:before[foe][1].hp-after[foe][1].hp,hits,move:log(b).find(l=>l.includes('|'+which+'|')),logs:log(b).filter(l=>l.startsWith('|-miss|')),before,after};
 }finally{b.destroy();}
}
function orderUp(owner,forceFishFaint){
 const a=full(host,fish),d=full(support,second),b=setup(owner,[a,d]);
 try{
  const h=b.p1.active[0],t=b.p1.active[1];
  const boost0={...h.boosts};assert.equal(boost0.atk,2);assert.ok(t.volatiles.commanding);
  if(forceFishFaint){
   // Controlled native faint resolution, not an assertion that spread hits
   // swallowed fish. Preserve host's already-applied Commander boosts.
   ko(b,[t,...b.p1.pokemon.filter(x=>!x.isActive)]);b.makeRequest('move');
  }
  const afterFaint={isActive:t.isActive,fainted:t.fainted,hostBoost:{...h.boosts},commanded:!!h.volatiles.commanded};
  deterministic(b);choose(b,[move(b,0,0,'Order Up',1)+', pass',move(b,1,0,'Protect')+', '+move(b,1,1,'Recover')]);
  // Protect prevents damage but some implementations trigger secondary on
  // hit only. Use a clean legitimate target that didn't Protect instead.
  const first={...h.boosts};
  if(!b.ended&&b.p1.requestState==='move'&&b.p2.requestState==='move'){
   choose(b,[move(b,0,0,'Order Up',2)+', pass',move(b,1,0,'Wish')+', '+move(b,1,1,'Recover')]);
  }
  return {afterFaint,boost0,first,final:{...h.boosts},log:log(b).filter(l=>l.includes('Order Up')||l.startsWith('|-boost|'))};
 }finally{b.destroy();}
}
function run(old,next){
 const rows=[];
 for(const [a,which] of [[primer,'Hyper Voice'],[chomp,'Rock Slide'],[heat,'Heat Wave'],[dragon,'Dragon Energy']])for(const seat of [0,1])for(const kind of ['linked','solo','two','twoProtect']){
  const cfg={kind,seat};rows.push({a:attack(old,a,which,cfg),b:attack(next,a,which,cfg)});
 }
 for(const ownAlly of [true,false])for(const kind of ['linked','solo'])rows.push({a:attack(old,chomp,'Earthquake',{kind,ownAlly}),b:attack(next,chomp,'Earthquake',{kind,ownAlly})});
 for(const seat of [0,1])for(const target of [1,2])rows.push({a:attack(old,primer,'Moonblast',{seat,target}),b:attack(next,primer,'Moonblast',{seat,target})});
 return {rows,orderUp:{old:[orderUp(old,false),orderUp(old,true)],new:[orderUp(next,false),orderUp(next,true)]}};
}
if(require.main===module){
 const [oldPath,newPath]=process.argv.slice(2);const old=load(oldPath,OLD),next=load(newPath,CANDIDATE);
 console.log(JSON.stringify(run(old,next),null,2));
}
module.exports={run,attack,setup,choose,move,ko,m,full,primer,chomp,heat,dragon,host,fish,support,second,orderUp,slots};
