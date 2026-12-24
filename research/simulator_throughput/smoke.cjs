'use strict';
// Offline smoke only. Uses the existing pinned simulator, no network.
// node research/simulator_throughput/smoke.cjs ABSOLUTE-PINNED-SIM-ROOT
const path=require('node:path'),{performance}=require('node:perf_hooks');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs');
const format='gen9championsvgc2026regmd';
const root=path.resolve(process.argv[2]),newPin='7aa073fb2e466ad984fa24619312f87e42543a46';
let owner;
if(process.argv[3]==='--new-reference'){
 // This research-only second oracle is explicitly pinned and verified; do
 // not alter Kirlia's production bridge or pass an arbitrary engine revision.
 const {execFileSync}=require('node:child_process');
 const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 if(head!==newPin)throw Error('Wrong matched newer reference');
 execFileSync('git',['diff','--quiet','HEAD','--','sim','data','lib','config/formats.ts'],{cwd:root});
 const secondary=require(path.join(root,'dist/sim/index.js'));
 owner={runtime:{revision:head},sim:secondary,team:t=>{const problems=new secondary.TeamValidator(format).validateTeam(structuredClone(t))||[];return{valid:!problems.length,problems}},clone:Simulator.prototype.clone,legal:Simulator.prototype.legal};
}else owner=new Simulator(root,format);
const sim=owner.sim;
const {extractChannelMessages}=require(path.join(path.resolve(process.argv[2]),'dist/sim/battle.js'));
const set=(species,item,ability,nature,evs,moves)=>({species,item,ability,nature,evs,moves:moves.split('|'),level:50,gender:'M'});
const fast={hp:2,spa:32,spe:32},fastP={hp:2,atk:32,spe:32},bulk={hp:32,atk:32,spd:2};
const a=[
set('Garchomp','Garchompite Z','Rough Skin','Timid',fast,'Earth Power|Draco Meteor|Rock Slide|Protect'),
set('Sneasler','White Herb','Unburden','Jolly',fastP,'Close Combat|Dire Claw|Fake Out|Protect'),
set('Primarina','Mystic Water','Liquid Voice','Modest',fast,'Hyper Voice|Moonblast|Protect|Haze'),
set('Heatran','Shuca Berry','Flash Fire','Modest',fast,'Heat Wave|Earth Power|Flash Cannon|Protect'),
set('Rillaboom','Assault Vest','Grassy Surge','Adamant',bulk,'Wood Hammer|Grassy Glide|Fake Out|High Horsepower'),
set('Incineroar','Sitrus Berry','Intimidate','Adamant',bulk,'Fake Out|Parting Shot|Flare Blitz|Protect'),
];
const d=[
set('Dondozo','Leftovers','Unaware','Adamant',bulk,'Order Up|Wave Crash|Earthquake|Protect'),
set('Tatsugiri','Tatsugirinite','Commander','Timid',fast,'Draco Meteor|Muddy Water|Icy Wind|Protect'),
set('Salamence','Salamencite','Intimidate','Jolly',fastP,'Double-Edge|Dragon Claw|Earthquake|Protect'),
set('Whimsicott','Focus Sash','Prankster','Timid',fast,'Tailwind|Moonblast|Encore|Protect'),
set('Froslass','Froslassite','Cursed Body','Timid',fast,'Blizzard|Shadow Ball|Icy Wind|Protect'),
set('Regidrago','Choice Scarf','Dragon\'s Maw','Timid',fast,'Dragon Energy|Draco Meteor|Earth Power|Dragon Pulse'),
];
const aAlt=structuredClone(a),dAlt=structuredClone(d);
aAlt[3].item='Heatranite';
dAlt[3]=set('Charizard','Focus Sash','Blaze','Timid',fast,'Flamethrower|Air Slash|Solar Beam|Protect');
const swapAlt=structuredClone(aAlt);
swapAlt[1]=set('Farigiraf','Mental Herb','Armor Tail','Sassy',{hp:32,spd:32,def:2},'Skill Swap|Psychic|Protect|Trick Room');
const voiceA=structuredClone(a),voiceD=structuredClone(d);
voiceA[0]=set('Salamence','Salamencite','Intimidate','Modest',fast,'Hyper Voice|Draco Meteor|Protect|Tailwind');
voiceD[0].item='Sitrus Berry';
for(const team of [a,d,aAlt,dAlt,swapAlt,voiceA,voiceD]){
 for(const m of team)if(sim.Dex.species.get(m.species).gender==='N')delete m.gender;
 const v=owner.team(team);if(!v.valid)throw Error(JSON.stringify(v.problems));
}
const teams=[a,d].map(t=>sim.Teams.export(t));
const cases=[
 {name:'z-v-mega-speed',cmds:[['team 1234','team 3412'],['move 2 1 mega, move 4','move 2 1 mega, move 4']]},
 {name:'z-v-commander-spread',cmds:[['team 1234','team 1234'],['move 3 mega, move 4','move 1 1, pass']]},
 {name:'commander-single-target-hyper-voice',teams:[voiceA,voiceD],cmds:[['team 1234','team 1234'],['move 1 mega, move 4','move 1 2, pass']]},
 {name:'flash-fire-through-mega',teams:[aAlt,dAlt],cmds:[['team 4213','team 4312'],['move 3 2, move 4','move 1 1, move 4'],['move 1 mega, move 4','move 4, move 2 1']]},
 {name:'pin-drift-flash-fire-skill-swap',kind:'known pin divergence',teams:[swapAlt,dAlt],cmds:[['team 4213','team 4312'],['move 3 2, move 1 -1','move 1 1, move 4'],['move 1, move 3','move 4, move 2 1']]},
];
function newBattle(seed,rs=[a,d]){return new sim.Battle({formatid:format,p1:{name:'p1',team:structuredClone(rs[0])},p2:{name:'p2',team:structuredClone(rs[1])},seed,send(){}})}
function phase(b,cmds){const pending=b.sides.map(s=>!!s.requestState);for(let i=0;i<2;i++)if(pending[i]){if(!b.choose(b.sides[i].id,cmds[i]))throw Error(JSON.stringify({error:b.sides[i].choice.error,cmd:cmds[i],req:b.sides[i].activeRequest}));}}
const relevant=s=>/^\|(?:move|switch|-mega|-formechange|detailschange|-ability|-boost|-damage|-miss|faint|turn)\|/.test(s);
const view=b=>b.sides.map(s=>s.active.map(m=>m?{species:m.species.name,hp:m.hp,maxhp:m.maxhp,speed:m.storedStats.spe,boosts:m.boosts,commanding:!!m.volatiles.commanding}:null));
const data=[];
for(const c of cases){const seed=[1,17,3,41],b=newBattle(seed,c.teams);try{for(const x of c.cmds)phase(b,x);data.push({...c,teams:c.teams?.map(t=>sim.Teams.export(t)),seed,view:view(b),lines:extractChannelMessages(b.log.join('\n'),[0])[0].filter(relevant)});}finally{b.destroy();}}
const loops=100,t0=performance.now();for(let i=0;i<loops;i++){const c=cases[i%2],b=newBattle([1,17,3,41]);try{for(const x of c.cmds)phase(b,x);}finally{b.destroy();}}
const bareMs=performance.now()-t0;
const full=[];
if(process.argv.includes('--full')){
 // Frozen small development transcript sample, not representative testing.
 // Two distinct constructed roster pairs x two seeds x both seats.
 const normalize=l=>l&&l!=='|'&&!l.startsWith('|t:|');
 for(const [k,rs] of [[0,[a,d]],[1,[swapAlt,dAlt]]])for(const num of [8021,9277])for(const seat of [0,1]){
  const pair=seat?[rs[1],rs[0]]:rs,seed=[1,num,3,(num*7)%65536],b=newBattle(seed,pair);
  const entry={k,num,seat,seed,teams:pair.map(t=>sim.Teams.export(t)),cmds:[]};
  let random=num;
  const randomIndex=n=>{random=(Math.imul(random,1664525)+1013904223)>>>0;return random%n};
  try{
   for(let i=0;!b.ended&&i<180;i++){
    const cmds=b.sides.map((s,j)=>!s.requestState?null:s.requestState==='teampreview'?(j===seat?'team 1234':'team 3412'):((ls)=>ls[randomIndex(ls.length)])(owner.legal(b,j)));
    entry.cmds.push(cmds);phase(b,cmds);
   }
   entry.status=b.ended?'complete':'censored';entry.winner=b.winner||null;entry.turn=b.turn;
   entry.public=extractChannelMessages(b.log.join('\n'),[0])[0].filter(normalize);
  }catch(e){entry.status='failed';entry.error=String(e)}finally{b.destroy();full.push(entry)}
 }
}
console.log(JSON.stringify({format,revision:owner.runtime.revision,teams,data,full,native:{loops,ms:bareMs}},null,2));
