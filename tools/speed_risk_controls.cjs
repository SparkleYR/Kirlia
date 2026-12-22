'use strict';
// Sealed synthetic mechanics only; no arbitrary input, phone or device state.
const {owner,sim}=require('./strategy_eval.cjs');
const {createPosition}=require('../src/python/kirlia/simulator/live-model.cjs');
const {usable}=require('./practice_reply_search.cjs');
const panel=require('../tests/fixtures/competitive/md-clock-holdout-v1.json');
const row=(id,species)=>{const m=panel.rosters.find(r=>r.id===id).team.find(x=>x.species===species);return {...m,species:sim.toID(m.species),moves:m.moves.map(sim.toID),ability:sim.toID(m.ability),item:sim.toID(m.item)};};
const set=(species,ability,moves,item='',nature='Serious',evs={})=>({species,ability,moves,item,nature,evs});
const garchomp=set('garchomp','roughskin',['dragonclaw','protect'],'','Jolly',{atk:32,spe:32,hp:2});
const sleep=set('milotic','competitive',['protect']);
const rain={...row('rain-1','Basculegion'),moves:['lastrespects','aquajet','flipturn','wavecrash']};
const sun=row('sun-1','Venusaur');
const snow=row('snow-1','Beartic');
const unburden=row('tailwind-clock-3','Sneasler');
const jolteon=row('rain-clock-2','Jolteon');
const event=(id,remaining=[2,2])=>({id,remaining});
function speed(b,side){return b.sides[side].active[0].getActionSpeed();}
function option(b,side,scenario){const allowed=usable(b,side,scenario);const cmd=allowed.find(c=>c.startsWith('move 1 1')&&c.endsWith(', move 1'));return cmd||allowed.find(c=>c.startsWith('move 1')&&c.endsWith(', move 1'));}
function native(focus,effect={},seat=1,endpoint=0){
 const groups=[[garchomp,sleep],[focus,set('heatran','flashfire',['protect'])]];
 const obs={...effect.pokemon};const conditions=effect.tailwind?{[seat===1?'opponent':'own']:{tailwind:effect.tailwind}}:{};
 const s=seat===1?{own:groups[0],opponent:groups[1]}:{own:groups[1],opponent:groups[0]};
 s.allow_mega={own:false,opponent:false};
 const side=seat===1?'opponent':'own';
 const l={turn:3,field:effect.field||{},sides:conditions,pokemon:{[side]:{[focus.species]:obs}}};
 const b=createPosition(owner,s,l,endpoint);
 try{const i=seat===1?1:0,cmd=[option(b,0,s),option(b,1,s)];if(cmd.some(x=>!x))throw Error('Missing native move');
  b.prng=new sim.PRNG([41,13,67,121]);const before=[speed(b,1-i),speed(b,i)];const n=owner.advanceBattle(b,cmd);try{
   const actions=n.log.slice(b.log.length).filter(x=>x.startsWith('|move|')).map(x=>x.split('|').slice(2,4));
   return {before,actions:actions.filter(x=>!['Protect','Detect'].includes(x[1])),focusSurvives:n.sides[i].active[0].hp>0};
  }finally{n.destroy();}
 }finally{b.destroy();}
}
const cases={rain:[rain,{}, {field:{weather:event('raindance')}}],sun:[sun,{}, {field:{weather:event('sunnyday')}}],snow:[snow,{}, {field:{weather:event('snowscape')}}],
 unburden:[unburden,{pokemon:{item_active:false}}, {pokemon:{item_active:false,volatiles:{itemlost:{turn:2}}}}],
 scarf:[{...garchomp,item:'choicescarf',nature:'Adamant'}, {}, {field:{magicroom:event('magicroom')}}],
 tailwind:[{...garchomp,nature:'Adamant'}, {tailwind:event('tailwind',[0,1])}, {tailwind:event('tailwind',[1,1])}],
 quickfeet:[{...jolteon,moves:['thunderbolt','detect']},{pokemon:{status:'par'},field:{}},{pokemon:{status:''},field:{}}]};
function check(){return Object.fromEntries(Object.entries(cases).map(([id,[m,a,b]])=>[id,[1,2].flatMap(seat=>[0,1,2].map(endpoint=>({seat,endpoint,a:native(m,a,seat,endpoint),b:native(m,b,seat,endpoint)}))) ]));}
module.exports={check,native,cases};if(require.main===module)console.log(JSON.stringify(check(),null,2));
