'use strict';
// Separate prospectively specified successful-revival fixture, not a rerun of
// any failed random-policy choice.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const root=path.resolve(process.argv[2]),pin='7aa073fb2e466ad984fa24619312f87e42543a46';
if(cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()!==pin)throw Error('Wrong pin');
const sim=require(path.join(root,'dist/sim/index.js')),owner={sim,clone:Simulator.prototype.clone,legal:Simulator.prototype.legal};
const {extractChannelMessages}=require(path.join(root,'dist/sim/battle.js')),panel=JSON.parse(fs.readFileSync(process.argv[3]));
const a=structuredClone(panel.groups[11].team),d=structuredClone(panel.groups[10].team);
a[1]={species:'Heatran',item:'Heatranite',ability:'Flash Fire',nature:'Modest',moves:['Earth Power','Flash Cannon','Heat Wave','Protect'],evs:{hp:2,spa:32,spe:32},level:50};
for(const r of [a,d]){for(const m of r){const s=sim.Dex.mod('champions').species.get(m.species);if(s.gender==='N')delete m.gender;else if(s.gender)m.gender=s.gender;}
 const errors=new sim.TeamValidator('gen9championsvgc2026regmd').validateTeam(structuredClone(r))||[];if(errors.length)throw Error(errors)}
const seed=[1,17,3,41],steps=[['team 1234','team 1234'],['move 3 2, move 3','move 2 2 mega, move 3'],['pass, switch 3',null],['move 4, move 4','move 4, move 3'],['switch 3, pass',null]];
const b=new sim.Battle({formatid:'gen9championsvgc2026regmd',seed,p1:{name:'p1',team:a},p2:{name:'p2',team:d},send(){}});
const rec=[];
try{
 for(const cmds of steps){
  const pending=b.sides.map(s=>!!s.requestState),menus=b.sides.map((s,j)=>pending[j]?arenaLegal(owner,b,j).sort():[]);
  rec.push({cmds,pending,menus,turn:b.turn});
  for(let i=0;i<2;i++)if(pending[i]){if(!menus[i].includes(cmds[i]))throw Error(JSON.stringify({expected:cmds[i],menu:menus[i]}));if(!b.choose(b.sides[i].id,cmds[i]))throw Error(b.sides[i].choice.error);}
 }
 const mon=b.sides[0].pokemon.find(m=>m.species.baseSpecies==='Heatran');
 if(!mon||mon.fainted||!mon.hp||mon.hp!==Math.floor(mon.maxhp/2))throw Error('Heatran not restored exactly to half');
 const pub=extractChannelMessages(b.log.join('\n'),[0])[0].filter(l=>l&&l!=='|'&&!l.startsWith('|t:|'));
 const actual={species:mon.species.name,hp:mon.hp,maxhp:mon.maxhp};
 console.log(JSON.stringify({pin,seed,teams:[a,d].map(t=>sim.Teams.export(t)),steps:rec,public:pub,actual},null,2));
}finally{b.destroy()}
