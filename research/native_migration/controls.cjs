'use strict';
const assert=require('node:assert/strict'),{setup,choose,move,ko,m,full,primer,chomp,heat,host,fish,support,second,slots}=require('./diagnostic.cjs');
const {arenaLegal,hasRevivalRequest,describeSwitch}=require('../../tools/recovery_menu.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const H=b=>b.log.filter(x=>x.startsWith('|move|')).map(x=>x.split('|').slice(2,4));
function speed(owner,scarf,room,par){
 // Snapshot only: same native action speeds/settings as earlier tests.
 const s={own:[{species:'salamencemega',ability:'aerilate',item:'salamencite',nature:'Timid',moves:['dragonclaw'],evs:{spe:32,atk:32,hp:2}},{species:'heatran',ability:'flashfire',item:'',nature:'Serious',moves:['protect'],evs:{}}],opponent:[{species:'garchomp',ability:'roughskin',item:scarf?'choicescarf':'',nature:'Jolly',moves:['dragonclaw'],evs:{spe:32,atk:32,hp:2}},{species:'milotic',ability:'competitive',item:'',nature:'Serious',moves:['protect'],evs:{}}],allow_mega:{own:false,opponent:false}};
 const ledger={turn:4,field:room?{trickroom:{id:'trickroom',remaining:[3,3]}}:{},pokemon:{opponent:{garchomp:{item_active:true,status:par?'par':''}}}};
 const b=createPosition(owner,s,ledger);let next;
 try{
  const before=b.sides.map(x=>x.active[0].getStat('spe'));b.prng=new owner.sim.PRNG([17,29,76,4]);
  next=owner.advanceBattle(b,['move 1 1, move 1','move 1 1, move 1']);
  return {before,order:H(next).filter(x=>x[1]==='Dragon Claw').map(x=>x[0].slice(0,3)),hp:slots(next)};
 }finally{next?.destroy();b.destroy();}
}
function priority(owner,fresh){
 const r=m('Rillaboom','Grassy Surge','Adamant',['Grassy Glide','Wood Hammer','Protect'],'',{hp:32,atk:32,spe:2});
 const sn=m('Sneasler','Unburden','Jolly',['Fake Out','Close Combat','Protect'],'White Herb',{hp:2,atk:32,spe:32});
 const b=setup(owner,[full(r,support),full(sn,second)]);
 try{if(!fresh){choose(b,[move(b,0,0,'Protect')+', '+move(b,0,1,'Protect'),move(b,1,0,'Protect')+', '+move(b,1,1,'Protect')]);}
  const before=b.log.length;choose(b,[move(b,0,0,'Grassy Glide',1)+', '+move(b,0,1,'Protect'),move(b,1,0,fresh?'Fake Out':'Close Combat',1)+', '+move(b,1,1,'Protect')]);
  const log=b.log.slice(before);return {attacks:log.filter(l=>l.startsWith('|move|')).map(l=>l.split('|')[3]),flinch:log.some(l=>l.startsWith('|cant|')&&l.includes('|flinch')),hp:slots(b)};
 }finally{b.destroy();}
}
function weather(owner,extended){
 const pel=m('Pelipper','Drizzle','Bold',['Protect','Tailwind'],'Damp Rock',{hp:32,def:32,spe:2});if(!extended)pel.item='Focus Sash';
 const b=setup(owner,[full(pel,support),full(heat,second)]);
 try{
  const initial=b.field.weatherState.duration,steps=[];
  for(let i=0;i<initial;i++){
   choose(b,[move(b,0,0,'Protect')+', '+move(b,0,1,'Protect'),move(b,1,0,'Protect')+', '+move(b,1,1,'Protect')]);
   steps.push(b.field.weather?b.field.weatherState.duration:0);
  }
  return {initial,steps,weather:b.field.weather};
 }finally{b.destroy();}
}
function revival(owner){
 const p=m('Pawmot','Volt Absorb','Jolly',['Revival Blessing','Protect','Double Shock','Fake Out'],'',{hp:2,atk:32,spe:32}),b=setup(owner,[full(p,support),full(heat,second)]);
 try{
  const v=b.p1.pokemon[2];ko(b,[v]);b.makeRequest('move');
  choose(b,[move(b,0,0,'Revival Blessing')+', '+move(b,0,1,'Protect'),move(b,1,0,'Protect')+', '+move(b,1,1,'Protect')]);
  const menu=arenaLegal(owner,b,0);
  assert.ok(hasRevivalRequest(b.p1));assert.deepEqual(menu,['switch 3, pass']);
  const label=describeSwitch(b.p1,0,'3');assert.match(label,/^Revive/);
  choose(b,[menu[0],null]);assert.equal(v.hp,Math.floor(v.maxhp/2));assert.ok(!v.fainted);
  return {menu,label,hp:v.hp,maxhp:v.maxhp,active:b.p1.active[0].species.id};
 }finally{b.destroy();}
}
function control(owner){
 return {speed:{normal:speed(owner,false,false,false),scarf:speed(owner,true,false,false),trick:speed(owner,true,true,false),par:speed(owner,true,false,true)},priority:{fresh:priority(owner,true),spent:priority(owner,false)},weather:{ordinary:weather(owner,false),extended:weather(owner,true)},revival:revival(owner)};
}
module.exports={control};
