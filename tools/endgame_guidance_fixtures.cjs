'use strict';
// Hand-designed, open-sheet synthetic M-D stress positions; not battle records.
const mon=(species,ability,moves,nature,evs,item='',extra={})=>({species,ability,moves,nature,evs,item,...extra});
const g=mon('garchomp','roughskin',['dragonclaw','earthquake','protect'],'Jolly',{spe:32,atk:32,hp:2});
const r=mon('rillaboom','grassysurge',['grassyglide','woodhammer','highhorsepower','protect'],'Adamant',{hp:32,atk:32,spe:2});
const p=mon('primarina','liquidvoice',['hypervoice','moonblast','protect'],'Modest',{spa:32,hp:32,spe:2},'leftovers');
const h=mon('heatran','flashfire',['heatwave','earthpower','protect'],'Modest',{spa:32,hp:32,spe:2});
const s=mon('sneasler','unburden',['closecombat','direclaw','fakeout','protect'],'Jolly',{spe:32,atk:32,hp:2});
const m=mon('milotic','competitive',['scald','recover','protect','icywind'],'Bold',{hp:32,def:32,spa:2},'leftovers');
const a=mon('arcanine','intimidate',['flareblitz','extremespeed','snarl','protect'],'Adamant',{atk:32,hp:32,spe:2});
const f=mon('froslassmega','snowwarning',['blizzard','shadowball','protect'],'Timid',{spe:32,spa:32,hp:2},'froslassite');
const effect=(id,n)=>({id,remaining:[n,n]});
const fixtures=[
 {id:'wind-expiry',theme:'one turn Tailwind, 2v2',own:[h,p],opponent:[g,s],hp:[[.68,.56],[.48,.56]],sides:{own:{tailwind:effect('tailwind',1)},opponent:{}}},
 {id:'room-expiry',theme:'last Trick Room turn, 2v2',own:[h,p],opponent:[g,r],hp:[[.57,.52],[.46,.81]],field:{trickroom:effect('trickroom',1),terrain:effect('grassyterrain',2)}},
 {id:'priority-denial',theme:'critical HP, fresh Fake Out, terrain expiration',own:[r,h],opponent:[s,f],hp:[[.16,.71],[.54,.22]],field:{terrain:effect('grassyterrain',1),weather:effect('snowscape',2)},opponentState:{sneasler:{active_turns:0}}},
 {id:'recovery-pp',theme:'recover and damage PP constrained, 1v1',own:[{...m,move_pp:{scald:1,recover:2,protect:1,icywind:2}}],opponent:[{...a,move_pp:{flareblitz:2,extremespeed:1,snarl:2,protect:1}}],hp:[[.36],[.72]]},
 {id:'repeated-protect',theme:'stall counter and partner offense',own:[p,h],opponent:[g,s],hp:[[.43,.27],[.37,.62]],ownState:{heatran:{last_move:'protect',protected_turn:7,protect_chain:1}}},
 {id:'preservation',theme:'2v2 plus reserve preservation',own:[h,r],opponent:[g,p],bench:{own:[s],opponent:[]},hp:[[.24,.49,.98],[.43,.76]]},
 {id:'two-versus-one',theme:'single fast priority attacker vs vulnerable pair',own:[r,h],opponent:[a],hp:[[.13,.31],[.65]],field:{terrain:effect('grassyterrain',1)}},
 {id:'forced-replacement',theme:'native prelude faint then choose one of two reserves',own:[h,p],opponent:[g,m],bench:{own:[s,r],opponent:[]},hp:[[.025,.72,.65,.78],[.48,.64]],prelude:['move 2 1, move 3','move 1 1, move 3']}
];
function position(owner,f,seat=1){
 const scenario={own:f.own,opponent:f.opponent,bench:f.bench||{},allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:true}};
 const ledger={turn:8,field:f.field||{},sides:f.sides||{},pokemon:{own:{},opponent:{}}};
 for(const [i,k] of ['own','opponent'].entries()){
  [...scenario[k],...(scenario.bench[k]||[])].forEach((m,j)=>ledger.pokemon[k][m.species]={hp:f.hp[i][j],active_turns:2,was_active:true,...(f[k+'State']?.[m.species]||{})});
 }
 if(seat===2){
  [scenario.own,scenario.opponent]=[scenario.opponent,scenario.own];
  scenario.bench={own:f.bench?.opponent||[],opponent:f.bench?.own||[]};
  ledger.pokemon={own:ledger.pokemon.opponent,opponent:ledger.pokemon.own};
  ledger.sides={own:ledger.sides.opponent||{},opponent:ledger.sides.own||{}};
 }
 return {scenario,ledger,prelude:f.prelude?(seat===2?[...f.prelude].reverse():f.prelude):null};
}
module.exports={fixtures,position};
