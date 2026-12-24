'use strict';
// Explicit synthetic local native mechanics controls, not a policy test.
// No live, hidden game, OCR, prior learning or train/test outcomes.
const assert=require('node:assert/strict'),path=require('node:path');
const {load,CANDIDATE,FORMAT}=require(process.argv[3]||'../native_migration/runtime.cjs');
const dir=process.argv[2],owner=load(dir,CANDIDATE),sim=owner.sim,dex=sim.Dex.mod('champions');
const extract=require(path.join(path.resolve(dir),'dist/sim/battle.js')).extractChannelMessages;
const lines=b=>extract(b.log.join('\n'),[0])[0].filter(x=>!x.startsWith('|t:|'));
function set(species,ability,item,moves,nature='Serious',evs={hp:32,atk:32,spe:2}){return {species,ability,item,moves,nature,evs,level:50};}
const M=set('Salamence','Intimidate','Salamencite',['Draco Meteor','Hyper Voice','Protect','Tailwind'],'Timid',{spa:32,spe:32,hp:2});
const W=set('Whimsicott','Prankster','Focus Sash',['Tailwind','Moonblast','Protect','Encore'],'Timid',{spe:32,hp:32,spa:2});
const P=set('Primarina','Liquid Voice','Mystic Water',['Hyper Voice','Moonblast','Protect','Haze'],'Modest',{hp:32,spa:32,spd:2});
const H=set('Heatran','Flash Fire','Shuca Berry',['Flash Cannon','Heat Wave','Earth Power','Protect'],'Timid',{spe:32,spa:32,hp:2});
const I=set('Incineroar','Intimidate','Sitrus Berry',['Fake Out','Flare Blitz','Throat Chop','Parting Shot'],'Adamant',{hp:32,atk:32,spd:2});
const R=set('Rillaboom','Grassy Surge','Miracle Seed',['Grassy Glide','Wood Hammer','Fake Out','Protect'],'Adamant',{hp:32,atk:32,spd:2});
const RA=set('Rillaboom','Grassy Surge','Assault Vest',['Grassy Glide','Wood Hammer','Fake Out','High Horsepower'],'Adamant',{hp:32,atk:32,spd:2});
const S=set('Sneasler','Unburden','White Herb',['Fake Out','Dire Claw','Close Combat','Protect'],'Jolly',{spe:32,atk:32,hp:2});
const F=set('Froslass','Cursed Body','Froslassite',['Blizzard','Shadow Ball','Protect','Icy Wind'],'Timid',{spe:32,spa:32,hp:2});
const Z=set('Garchomp','Rough Skin','Garchompite Z',['Draco Meteor','Earth Power','Power Gem','Protect'],'Modest',{spe:32,spa:32,hp:2});
const CS=set('Garchomp','Rough Skin','Choice Scarf',['Dragon Claw','Earthquake','Rock Slide','Stomping Tantrum'],'Jolly',{spe:32,atk:32,hp:2});
const SC=set('Regidrago','Dragon’s Maw','Choice Scarf',['Dragon Energy','Dragon Pulse','Earth Power','Draco Meteor'],'Modest',{spe:32,spa:32,hp:2});
const LO=set('Regidrago','Dragon’s Maw','Life Orb',['Dragon Energy','Dragon Pulse','Earth Power','Protect'],'Modest',{spe:32,spa:32,hp:2});
const A=set('Farigiraf','Armor Tail','Sitrus Berry',['Helping Hand','Trick Room','Psychic','Protect'],'Sassy',{hp:32,spd:32,def:2});
const T=set('Tyranitar','Sand Stream','Tyranitarite',['High Horsepower','Rock Slide','Knock Off','Protect'],'Brave',{hp:32,atk:32,spd:2});
const E=set('Excadrill','Sand Rush','Focus Sash',['High Horsepower','Iron Head','Rock Slide','Protect'],'Brave',{hp:32,atk:32,spd:2});
const fillers=[
 set('Gholdengo','Good as Gold','Life Orb',['Make It Rain','Nasty Plot','Protect','Shadow Ball'],'Modest',{spa:32,spe:32,hp:2}),
 set('Milotic','Competitive','Sitrus Berry',['Ice Beam','Icy Wind','Protect','Scald'],'Calm',{hp:32,spd:32,def:2}),
 set('Cobalion','Justified','Grassy Seed',['Body Press','Iron Defense','Iron Head','Protect'],'Impish',{def:32,hp:32,spe:2}),
 set('Sylveon','Pixilate','Fairy Feather',['Detect','Hyper Beam','Hyper Voice','Quick Attack'],'Modest',{hp:32,spa:32,spd:2}),
 set('Gengar','Cursed Body','Gengarite',['Perish Song','Protect','Shadow Ball','Sludge Bomb'],'Modest',{spe:32,spa:32,hp:2})
];
function root(own,opp){
 const check=x=>{const team=[...x];for(const f of fillers){if(team.length===6)break;if(team.every(p=>dex.toID(p.item)!==dex.toID(f.item)&&dex.toID(p.species)!==dex.toID(f.species)))team.push(f);}const r=owner.team(structuredClone(team));assert(r.valid,'Illegal control set: '+r.problems.join('; '));return r.team;};
 // Legal six registered, explicitly bring first four. No actual competitive registration.
 const b=new sim.Battle({formatid:FORMAT,seed:[525,101,733,9617],send(){},p1:{name:'Student',team:check(own)},p2:{name:'Practice',team:check(opp)}});
 assert(b.choose('p1','team 1234'));assert(b.choose('p2','team 1234'));return b;
}
const m=(name,loc=0,mega=false)=>({name,loc,mega}),sw=n=>({switch:n});
function cmd(b,i,parts){
 const s=b.sides[i],a=s.activeRequest;
 return parts.map((p,k)=>{
  if(p.switch)return 'switch '+p.switch;
  if(p.name==='pass')return 'pass';
  const v=a.active[k].moves.findIndex(q=>q.id===dex.toID(p.name));assert(v>=0,p.name+' missing');
  return 'move '+(v+1)+(p.loc?' '+p.loc:'')+(p.mega?' mega':'');
 }).join(', ');
}
function snapshot(b){
 return {turn:b.turn,request:b.sides.map(s=>s.requestState||''),
  field:{weather:b.field.weather,terrain:b.field.terrain,room:b.field.pseudoWeather.trickroom?.duration??0},
  p:b.sides.map(s=>s.active.map(p=>p?{name:p.species.name,hp:p.hp,max:p.maxhp,speed:p.getStat('spe'),ability:p.ability,item:p.item,status:p.status,fainted:p.fainted}:null))};
}
const outcomes=[];
function run(b,label,own,opp,seed=53){
 const w=owner.clone(b);try{
  w.prng=new sim.PRNG([113,seed,197,311]);
  const before=snapshot(w),l=[owner.legal(w,0),owner.legal(w,1)],c=[cmd(w,0,own),cmd(w,1,opp)];assert(l[0].includes(c[0]),label+' own illegal '+c[0]);assert(l[1].includes(c[1]),label+' foe illegal '+c[1]);
  const at=lines(w).length;assert(w.choose('p1',c[0]));assert(w.choose('p2',c[1]));
  const ev=lines(w).slice(at),moves=ev.filter(l=>l.startsWith('|move|')).map(l=>{const p=l.split('|');return {who:p[2],move:p[3],target:p[4]};});
  const z={label,seed,before,after:snapshot(w),chosen:c,legal:l,events:ev,moves};outcomes.push(z);return z;
 }finally{w.destroy();}
}
const first=(z,move)=>z.moves.findIndex(m=>m.move===move),acted=(z,move)=>first(z,move)>=0;
function speed(){
 for(const [name,set,mega,attack] of [['megaZ',Z,true,'Draco Meteor'],['deferZ',Z,false,'Draco Meteor'],['scarf',CS,false,'Dragon Claw']]){
  const b=root([M,W,P,H],[set,R,I,S]);try{
   const a=run(b,name+' no-tailwind',[m('Draco Meteor',1,true),m('Moonblast',2)],[m(attack,1,mega),m('Protect')]);
   const t=run(b,name+' tailwind',[m('Draco Meteor',1,true),m('Tailwind')],[m(attack,1,mega),m('Protect')]);
   const g=run(b,name+' tailwind-denied',[m('Protect',0,true),m('Tailwind')],[m(attack,1,mega),m('Fake Out',2)]);
   const order=(z)=>z.moves.filter(v=>/Draco Meteor|Dragon Claw/.test(v.move)).map(v=>v.who.slice(0,3));
   assert.equal(order(a)[0],name==='deferZ'?'p1a':'p2a',label(a));
   assert.equal(order(t)[0],'p1a',label(t));assert(acted(t,'Tailwind'));
   assert.equal(first(g,'Fake Out')>=0,true);assert(!acted(g,'Tailwind'));assert.equal(g.after.p[0][0].hp,g.before.p[0][0].hp);
  }finally{b.destroy();}
 }
}
const label=z=>z.label;
function helping(){
 for(const [name,r] of [['scarf',SC],['orb',LO]]){
  const b=root([M,P,I,H],[r,A,R,S]);try{
   const a=run(b,name+' dragon-energy immediate attack',[m('Draco Meteor',1,true),m('Moonblast',2)],[m('Dragon Energy'),m('Helping Hand',-1)]);
   const p=run(b,name+' dragon-energy protect',[m('Protect',0,true),m('Moonblast',1)],[m('Dragon Energy'),m('Helping Hand',-1)]);
   const s=run(b,name+' dragon-energy switch',[sw(3),m('Moonblast',1)],[m('Dragon Energy'),m('Helping Hand',-1)]);
   for(const z of [a,p,s]){assert.equal(z.after.p[0][1].hp,z.before.p[0][1].hp,'Dragon immunity');assert(acted(z,'Helping Hand'));}
   assert.equal(p.after.p[0][0].hp,p.before.p[0][0].hp,'first successful Protect');
  }finally{b.destroy();}
 }
}
function room(){
 const b=root([H,P,M,I],[T,E,A,R]);try{
  // Pure synthetic fixture: native Mega and native pseudoWeather hooks,
  // then declared remaining-duration and 30%-HP stress fixture. No claim
  // this artificial setup was reconstructed from a real game.
  assert(b.actions.runMegaEvo(b.p2.active[0]));b.p1.active[0].hp=Math.floor(b.p1.active[0].maxhp*.30);b.makeRequest('move');
  for(const present of [true,false]){
   if(present){assert(b.field.addPseudoWeather('trickroom',b.p2.active[0]));b.field.pseudoWeather.trickroom.duration=1;}
   else b.field.removePseudoWeather('trickroom');
   const a=run(b,'room-'+present+' heatran attack',[m('Flash Cannon',1),m('Hyper Voice')],[m('High Horsepower',1),m('Protect')]);
   const p=run(b,'room-'+present+' heatran protect',[m('Protect'),m('Hyper Voice')],[m('High Horsepower',1),m('Protect')]);
   const s=run(b,'room-'+present+' heatran switch',[sw(3),m('Hyper Voice')],[m('High Horsepower',1),m('Protect')]);
   assert.equal(p.after.p[0][0].hp,p.before.p[0][0].hp);assert.equal(s.after.p[0][0].species??s.after.p[0][0].name,'Salamence');
   assert.equal(a.before.field.room,present?1:0);
  }
 }finally{b.destroy();}
}
function snow(){
 const b=root([RA,S,M,P],[F,S,I,H]);try{
  // Explicit synthetic HP/entry stress; no extrapolation from unknown live bars.
  b.p1.active[0].hp=Math.floor(b.p1.active[0].maxhp*.12);b.p2.active[0].hp=Math.floor(b.p2.active[0].maxhp*.08);
  for(const mega of [false,true])for(const fresh of [true,false]){
   b.p2.active[1].activeMoveActions=fresh?0:1;b.p2.active[1].activeTurns=fresh?0:2;b.makeRequest('move');
   const a=run(b,'snow mega='+mega+' fresh='+fresh+' priority',[m('Grassy Glide',1),m('Dire Claw',2)],[m('Blizzard',0,mega),m('Fake Out',1)]);
   const d=run(b,'snow mega='+mega+' fresh='+fresh+' ordinary',[m('High Horsepower',2),m('Dire Claw',1)],[m('Blizzard',0,mega),m('Fake Out',1)]);
   if(!fresh)assert(acted(a,'Grassy Glide'),'spent Fake Out cannot flinch');if(fresh)assert(!acted(a,'Grassy Glide'),'fresh Fake Out denies weaker priority');
  }
 }finally{b.destroy();}
 const x=root([RA,S,M,P],[F,S,I,H]);try{
  // Direct before/after physical damage witness with identical seed. All
  // other moves are Protect and target remains permitted; not extrema.
  const a=run(x,'full Froslass base Wood Hammer',[m('Wood Hammer',1),m('Protect')],[m('Shadow Ball',2),m('Protect')]);
  const z=run(x,'full Froslass Mega+Snow Wood Hammer',[m('Wood Hammer',1),m('Protect')],[m('Shadow Ball',2,true),m('Protect')]);
  const dmg=r=>r.before.p[1][0].hp-r.after.p[1][0].hp;
  assert(dmg(z)<dmg(a),'post-Mega snow defense reduces actual physical hit');
 }finally{x.destroy();}
}
speed();helping();room();snow();console.log(JSON.stringify({runtime:owner.runtime.revision,meaning:'explicit local native conditional mechanics, no strategic policy claims',n:outcomes.length,outcomes},null,2));
