'use strict';
const M=(species,ability,moves,nature='Modest',item='',evs={spa:32,spe:32,hp:2})=>({species,ability,moves,nature,item,evs});
const physical={atk:32,spe:32,hp:2},slow={hp:32,spa:32,spd:2},bulky={hp:32,atk:32,spd:2};
const scene=(own,opponent,bench={own:[],opponent:[]})=>({own,opponent,bench,known_four:{own:true,opponent:true},allow_mega:{own:false,opponent:false}});
const hp=(h,extra={})=>({hp:h,active_turns:2,...extra});
const ks=['shellarmor','oblivious'];
const g=M('garchomp','roughskin',['earthquake','dragonclaw','protect'],'Jolly','',physical),rot=M('rotomwash','levitate',['hydropump','protect'],'Modest','',slow);
const heat=M('heatran','flashfire',['protect','flashcannon','earthpower'],'Modest','',slow),ty=M('tyranitar','sandstream',['highhorsepower','crunch','protect'],'Adamant','',bulky);
const tox=M('torkoal','drought',['protect','earthpower','heatwave'],'Quiet','',slow),snea=M('sneasler','unburden',['closecombat','direclaw'],'Jolly','',physical);
const pri=M('primarina','liquidvoice',['hypervoice','moonblast','protect']),sal=M('salamence','intimidate',['dracometeor','protect']);
const dozo=M('dondozo','unaware',['wavecrash','orderup'],'Adamant','',bulky),tatsu=M('tatsugiri','commander',['dracometeor','muddywater']);
const reg=M('regidrago','dragonsmaw',['dragonenergy','dragonpulse'],'Timid'),rin=M('incineroar','intimidate',['flareblitz','fakeout'],'Adamant','',bulky);
const world=(m,pts)=>({...m,evs:{...m.evs,...pts}});
function cases(){return [
 {id:'immunity',why:'Ground cannot hit Levitate Rotom-W, but Dragon Claw can close.',roots:['earthquake','dragonclaw','protect'],scenarios:[scene([g],[rot]),scene([g],[{...rot,item:'Sitrus Berry'}])],ledger:{turn:7,pokemon:{own:{garchomp:hp(.10)},opponent:{rotomwash:hp(.09)}}}},
 {id:'room-expiry',why:'Only one slow-attack advantage remains before it reverses.',roots:['protect','earthpower','heatwave'],scenarios:[scene([tox],[snea]),scene([tox],[world(snea,{spe:16,hp:18})])],ledger:{turn:6,field:{trickroom:{id:'trickroom',remaining:[1,1]}},pokemon:{own:{torkoal:hp(.08)},opponent:{sneasler:hp(.19)}}}},
 {id:'guard-chain',why:'One previous successful Protect; a faster damaging move can finish.',roots:['protect','flashcannon','earthpower'],scenarios:[scene([heat],[ty]),scene([heat],[{...ty,item:'Shuca Berry'}])],ledger:{turn:8,pokemon:{own:{heatran:hp(.08,{protected_turn:7,protect_chain:1,volatiles:{stall:true}})},opponent:{tyranitar:hp(.12)}}}},
 {id:'commander',why:'Swallowed Tatsugiri cannot be treated as a second material target; host defeat releases it.',roots:['hypervoice','moonblast','protect'],scenarios:[scene([pri],[dozo,tatsu]),scene([pri],[{...dozo,item:'Leftovers'},tatsu])],ledger:{turn:7,pokemon:{own:{primarina:hp(.48)},opponent:{dondozo:hp(.10,{boosts:{atk:2,def:2,spa:2,spd:2,spe:2}}),tatsugiri:hp(.20)}},interactions:{opponent:{host:'dondozo',partner:'tatsugiri'}}}},
 {id:'forced-replacement',why:'Choosing a Fairy or a Dragon is an explicit replacement decision, not an attack.',roots:[],replacement:true,scenarios:[scene([rin],[reg],{own:[pri,sal],opponent:[]}),scene([rin],[{...reg,item:'Choice Scarf'}],{own:[pri,sal],opponent:[]})],ledger:{turn:9,pokemon:{own:{incineroar:hp(.01),primarina:hp(1),salamence:hp(.25)},opponent:{regidrago:hp(.15)}}}}
, {id:'single-forced-slot',why:'One partner remains as a real active slot, so only one bench Pokémon can enter; the other remains in reserve.',roots:[],replacement:true,preceding:['move 1 1, move 1','move 2 1, move 3'],scenarios:[scene([rin,heat],[reg,g],{own:[pri,sal],opponent:[]}),scene([rin,heat],[{...reg,item:'Choice Scarf'},g],{own:[pri,sal],opponent:[]})],ledger:{turn:9,pokemon:{own:{incineroar:hp(.01),heatran:hp(.45),primarina:hp(.4),salamence:hp(.35)},opponent:{regidrago:hp(.45),garchomp:hp(.4)}}}}
];}
module.exports={cases};
