'use strict';
// Prospective, offline-only native trace generator; no policy strength objective.
// Writes every attempted synthetic game as JSONL, never retries a failure.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const {performance}=require('node:perf_hooks');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs');
const {arenaLegal}=require('../../tools/recovery_menu.cjs');
const root=path.resolve(process.argv[2]),panelPath=path.resolve(process.argv[3]),pin='7aa073fb2e466ad984fa24619312f87e42543a46',format='gen9championsvgc2026regmd';
if(cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()!==pin)throw Error('Wrong reference pin');
cp.execFileSync('git',['diff','--quiet','HEAD','--','sim','data','lib','config/formats.ts'],{cwd:root});
const sim=require(path.join(root,'dist/sim/index.js')),{extractChannelMessages}=require(path.join(root,'dist/sim/battle.js'));
const owner={sim,clone:Simulator.prototype.clone,legal:Simulator.prototype.legal};
const bytes=fs.readFileSync(panelPath),panel=JSON.parse(bytes);
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),dex=sim.Dex.mod('champions');
const id=x=>String(x).toLowerCase().replace(/[^a-z0-9]/g,'');
const normalize=l=>l&&l!=='|'&&!l.startsWith('|t:|');
for(const group of panel.groups){
 for(const m of group.team){const s=dex.species.get(m.species);if(s.gender==='N')delete m.gender;else if(s.gender)m.gender=s.gender;}
 const errors=new sim.TeamValidator(format).validateTeam(structuredClone(group.team))||[];
 if(errors.length)throw Error(JSON.stringify({group:group.archetype,errors}));
}
const seeds=[42043,49019,56039,63269],brings=['1234','1243','1256','1265'];
const oracle=(groups,seed)=>new sim.Battle({formatid:format,seed,send(){},p1:{name:'p1',team:structuredClone(groups[0].team)},p2:{name:'p2',team:structuredClone(groups[1].team)}});
function command(s,menu,group,seed,turn,bring){
 if(s.requestState==='teampreview'){const cmd='team '+bring;if(!menu.includes(cmd))throw Error('Preview excluded '+cmd);return cmd;}
 if(s.requestState==='switch')return menu[Math.abs((seed+turn*911)>>>0)%menu.length];
 const score=c=>c.split(', ').reduce((acc,x,i)=>{
   if(x.startsWith('pass'))return acc;
   if(x.startsWith('switch'))return acc+((turn+i+seed)%6===0?7:-5);
   const part=x.match(/^move (\d+)(?: (-?\d+))?(?: (mega(?:x|y)?))?$/);if(!part)return acc-100;
   const slot=s.activeRequest.active[i],m=slot?.moves?.[Number(part[1])-1];if(!m)return acc-100;
   const move=id(m.id||m.move),effect=dex.moves.get(move),sp=s.active[i]?.species?.baseSpecies||s.active[i]?.species?.name;
   let n=effect.category==='Status'?0:4;if(Number(part[2])<0&&effect.category!=='Status')n-=30;
   if(part[3])n+=80;
   if(move==='revivalblessing')n+=100;
   if(turn===1&&group.hints[id(sp)]===move)n+=30;
   if(move==='encore'&&turn>1&&turn%3===0)n+=10;
   if(move==='protect'&&turn>1&&(turn+i+seed)%4===0&&s.active[i]?.lastMove?.id!=='protect')n+=9;
   if(['tailwind','trickroom','auroraveil','reflect','lightscreen','followme','ragepowder','partingshot','swordsdance'].includes(move)&&turn>1&&turn%5===2)n+=8;
   // Deterministic per candidate/slot jitter: coverage policy, independent of battle RNG.
   const f=sha(String(seed)+':'+turn+':'+i+':'+x);
   return acc+n+parseInt(f.slice(0,4),16)/65536*3;
 },0);
 return menu.map(c=>[c,score(c)]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0][0];
}
function phase(b,cmds){const pending=b.sides.map(s=>!!s.requestState);for(let j=0;j<2;j++)if(pending[j]){if(!b.choose(b.sides[j].id,cmds[j]))throw Error('Native choice rejected '+j+' '+cmds[j]+': '+b.sides[j].choice.error);}}
const begun=performance.now();
for(let g=0;g<panel.groups.length;g++)for(let si=0;si<seeds.length;si++)for(const seat of [0,1]){
 const other=(g+5)%panel.groups.length,groups=seat?[panel.groups[other],panel.groups[g]]:[panel.groups[g],panel.groups[other]];
 const num=seeds[si],seed=[616,num,33,(num*7+g*311)%65536],b=oracle(groups,seed);
 const data={group:g,other,num,seat,seed,archetypes:groups.map(x=>x.archetype),teams:groups.map(x=>sim.Teams.export(x.team)),panel:sha(bytes),steps:[]};
 try{
  for(let i=0;!b.ended&&i<220;i++){
   const pending=b.sides.map(s=>s.requestState||null);
   const menus=b.sides.map((s,j)=>pending[j]?arenaLegal(owner,b,j).sort():[]);
   const cmds=b.sides.map((s,j)=>pending[j]?command(s,menus[j],groups[j],(num+g*313+j*67)>>>0,b.turn,j===seat?brings[si]:brings[(si+1)%4]):null);
   data.steps.push({turn:b.turn,pending,menus,cmds});phase(b,cmds);
  }
  data.status=b.ended?'complete':'censored';data.turn=b.turn;data.winner=b.winner||null;
  data.public=extractChannelMessages(b.log.join('\n'),[0])[0].filter(normalize);
 }catch(e){data.status='failed';data.error=String(e);data.turn=b.turn;}
 finally{b.destroy();process.stdout.write(JSON.stringify(data)+'\n');}
}
console.error(JSON.stringify({elapsed_ms:performance.now()-begun,pin,panel:sha(bytes)}));
