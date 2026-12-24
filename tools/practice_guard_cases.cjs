'use strict';
// Open synthetic positions for offline mechanics and terminal comparisons.
// These boards are not reconstructed phone games or tournament observations.
const mon=(species,ability,moves,nature='Jolly',evs={atk:32,spe:32,hp:2})=>({species,ability,moves,nature,evs});
const special=(species,ability,moves)=>mon(species,ability,moves,'Timid',{spa:32,spe:32,hp:2});
const g=mon('garchomp','roughskin',['stompingtantrum','protect']);
const s=mon('sneasler','unburden',['closecombat','protect']);
const foes=[special('gholdengo','goodasgold',['makeitrain']),special('farigiraf','armortail',['hypervoice'])];
const clock=[{id:'tailwind-expiry',sides:{opponent:{tailwind:{id:'tailwind',remaining:[1,1]}}}},
 {id:'trick-room-expiry',field:{trickroom:{id:'trickroom',remaining:[1,1]}}}];
const timed=clock.map(c=>({...c,own:[g,s],opponent:foes,hp:[[.08,.08],[.18,.18]]}));
const q=special('primarina','liquidvoice',['hypervoice','protect']);
// Both slower foes are within spread KO range; at end of turn poison
// will finish Primarina. One-turn survival has no terminal value here.
const attack={id:'solo-poison-cleanup',own:[q],opponent:[special('torkoal','whitesmoke',['flamethrower']),special('camerupt','solidrock',['earthpower'])],
 hp:[[.05],[.16,.25]],ownState:{primarina:{status:'psn',protected_turn:7,protect_chain:1,last_move:'protect'}}};
// Same receiving side as the previous solo board, without poison. Here a
// *repeat* Protect is the only route past the final opposing Tailwind turn.
const repeat={...attack,id:'repeat-for-wind',sides:clock[0].sides,ownState:{primarina:{protected_turn:7,protect_chain:1,last_move:'protect'}}};
module.exports={cases:[...timed,attack,repeat],timed,attack,repeat};
