'use strict';
// A two-seat native M-D match; never an adapter for an external battle.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {singleProtectMenu}=require('./practice_one_protect.cjs');
const {createInterface}=require('node:readline');
const {arenaLegal,hasRevivalRequest,describeSwitch,describeTarget}=require('./recovery_menu.cjs');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const preview=require('../src/python/kirlia/simulator/md_preview.cjs');
const stock=preview.validate(require('../src/python/kirlia/resources/md-preview.json'));
const ROOT=path.resolve(__dirname,'..'),DIR=path.join(ROOT,'out/engine/md/upstream');
const FORMAT='gen9championsvgc2026regmd',VERSION='kirlia-offline-match-1';
const rows=require('../tests/fixtures/competitive/md-clock-holdout-v1.json').rosters;
const PRESET=new Map(rows.map(r=>[r.id,r.team]));
const RATED=['rated-1','rated-2','rated-3','rated-4'];
const panelMeta=require('../tests/fixtures/competitive/md-recovery-panel-v1.json');
const PANEL=panelMeta.rosters.map(r=>r.id);
const known=id=>PRESET.has(id)||RATED.includes(id)||PANEL.includes(id);
function ratedTeam(id,bytes){
 const pin=require('../tests/fixtures/competitive/md-ladder-draw-v3.json').sha256;
 if(!RATED.includes(id)||crypto.createHash('sha256').update(bytes).digest('hex')!==pin)throw Error('Rated panel checksum mismatch; rebuild with node tools/random_ladder_panel_v3.cjs');
 return JSON.parse(bytes).rosters.find(r=>r.id===id).team;
}
function opponentTeam(id){
 if(PRESET.has(id))return PRESET.get(id);
 if(PANEL.includes(id)){
  const raw=require('node:zlib').gunzipSync(fs.readFileSync(path.join(ROOT,'tests/fixtures/competitive/md-recovery-panel-v1.json.gz')),{maxOutputLength:256*1024});
  if(crypto.createHash('sha256').update(raw).digest('hex')!==panelMeta.sha256)throw Error('Bundled tournament registration mismatch');
  return JSON.parse(raw).rosters.find(r=>r.id===id).team;
 }
 const file=path.join(ROOT,'out/random-v3-panel.json');
 if(!fs.existsSync(file))throw Error('Rated panel not installed. Rebuild locally: node tools/random_ladder_panel_v3.cjs');
 return ratedTeam(id,fs.readFileSync(file));
}
const MAX_BYTES=2*1024*1024,MAX_REQUESTS=4096;
const HELP=`Kirlia • M-D offline doubles
node tools/offline_arena.cjs [--team FILE] [--opponent ID] [--seed 0..65535] [--save FILE]
  --team FILE       Showdown paste or JSON array of six; default: Kirlia practice six
  --opponent ID     synthetic or reconstructed rated team; see --list (default: rain-1)
  --self-play       play a complete native battle with no prompts
  --actor           use the shipped frozen move actor on a public world (no external weights)
  --survival-challenger  experimental early-turn native survival comparison
  --plan-challenger  experimental offline two-turn tactical plan comparison (no extra weights)
  --actor-first     experimental optional matched reply verification; needs --models and --database
  --bot-side SIDE   with --self-play and actor modes: trainer or opponent (default)
  --opponent-bring N select four distinct registered slots for a practice opening
  --opponent tournament-draw  seeded draw from six identified high-placing tournament registrations
  --lean            experimental local opponent (requires --models DIR --database FILE)
  --save FILE       save one private, non-overwriting postgame replay including your sheet
  --replay FILE     replay a saved match and verify its public transcript
  --list            list available opposing rosters
No phone, server, external game state or external recommendations. Use 'quit' at any prompt.`;
function parse(args){
 const o={opponent:'rain-1',seed:23},seen=new Set();
 for(let i=0;i<args.length;i++){
  const k=args[i];if(seen.has(k))throw Error('Duplicate option: '+k);seen.add(k);
  if(['--list','--help','--self-play','--lean','--actor','--actor-first','--plan-challenger','--survival-challenger'].includes(k)){o[k.slice(2)]=true;continue;}
  if(!['--seed','--team','--opponent','--save','--replay','--models','--database','--opponent-bring','--bot-side'].includes(k))throw Error('Unknown option: '+k);
  const v=args[++i];if(!v||v.startsWith('--'))throw Error('Missing value for '+k);o[k.slice(2)]=v;
 }
 if(!/^\d{1,5}$/.test(String(o.seed))||Number(o.seed)>65535)throw Error('Seed must be 0..65535');o.seed=Number(o.seed);
 if(o.opponent==='tournament-draw'){
  const pool=PANEL.filter(x=>x.startsWith('recovery-top-'));o.opponent=pool[crypto.createHash('sha256').update('practice-v1:'+o.seed).digest().readUInt32BE(0)%pool.length];
 }
 if(o['opponent-bring']&&(!/^[1-6]{4}$/.test(o['opponent-bring'])||new Set(o['opponent-bring']).size!==4))throw Error('--opponent-bring requires four distinct slots');
 if(!known(o.opponent))throw Error('Unknown opponent; use --list');
 if(o.replay&&seen.size!==1)throw Error('--replay cannot be combined with match options');
 if([o.lean,o.actor,o['actor-first'],o['plan-challenger'],o['survival-challenger']].filter(Boolean).length>1)throw Error('Choose a single offline policy');
 if(o['bot-side']&&(!o['self-play']||!(o.actor||o['actor-first']||o['plan-challenger']||o['survival-challenger'])||!['trainer','opponent'].includes(o['bot-side'])))throw Error('--bot-side trainer|opponent requires --self-play and an actor mode');
 const aux=o.lean||o['actor-first'];if(!!aux!==!!(o.models&&o.database)||(!aux&&(o.models||o.database)))throw Error('--lean or --actor-first requires both --models DIR and --database FILE');
 return o;
}
function read(file){
 const stat=fs.statSync(file);
 if(!stat.isFile()||stat.size>MAX_BYTES)throw Error('Input must be a local file under 2 MiB');
 return fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
}
function clean(text){return String(text).replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ');}
function runtime(){
 try{return new Simulator(DIR,FORMAT);}
 catch(e){throw Error('M-D simulator unavailable or wrong revision. Run python tools/setup_simulator.py --regulation M-D. '+e.message);}
}
function team(owner,raw){
 if(typeof raw==='string'&&raw.trimStart().startsWith('['))raw=JSON.parse(raw);
 const res=owner.team(raw);if(!res.valid||res.team.length!==6)throw Error('Expected a legal M-D registration of six. '+res.problems.join('; '));
 return res.team;
}
// Public protocol only: Showdown strips private split-channel health and names.
// Exact HP and legal move/PP menus of the controlling seat come from its request.
function publicLines(b){
 return require(path.join(DIR,'dist/sim/battle.js')).extractChannelMessages(b.log.join('\n'),[0])[0]
 .filter(l=>l&&l!=='|'&&!l.startsWith('|t:|'));
}
function board(lines){
 const active={},six={p1:[],p2:[]};
 for(const line of lines){
  const [,kind,who,details,hp]=line.split('|'),slot=who?.split(':')[0];
  if(kind==='poke'&&six[who])six[who].push(details.split(',')[0]);
  if(!/^p[12][ab]$/.test(slot||''))continue;
  if(['switch','drag','replace'].includes(kind)){active[slot]={species:details.split(',')[0],hp:hp||active[slot]?.hp||'?'};continue;}
  if(kind==='swap'&&/^[01]$/.test(details)){
   const dst=slot.slice(0,2)+'ab'[+details];[active[slot],active[dst]]=[active[dst],active[slot]];continue;
  }
  if(!active[slot])continue;
  if(['detailschange','-formechange'].includes(kind))active[slot].species=details.split(',')[0];
  if(['-damage','-heal','-sethp'].includes(kind))active[slot].hp=details;
  if(kind==='-sethp'&&hp){const other=hp.split(':')[0];if(active[other])active[other].hp=line.split('|')[5]||active[other].hp;}
  if(kind==='faint')active[slot].hp='0 fnt';
 }
 return {active,six};
}
function desc(b,i,slot,part,pub){
 const s=b.sides[i],q=s.activeRequest;
 const [kind,n,...opts]=part.split(' ');
 if(kind==='pass')return 'Pass';
 if(kind==='switch')return describeSwitch(s,slot,n);
 const m=q.active?.[slot]?.moves?.[+n-1]; if(!m)throw Error('Native move missing from request');
 const t=opts.find(v=>/^-?[12]$/.test(v)),isMega=opts.find(v=>v.startsWith('mega'));
 let dest='';
 if(t){const ally=Number(t)<0,loc=(ally?s.id:b.sides[1-i].id)+'ab'[Math.abs(+t)-1];
  dest=describeTarget(pub,loc,ally);}
 return m.move+' ['+m.pp+'/'+m.maxpp+' PP]'+dest+(isMega?' + '+isMega.toUpperCase():'');
}
function previewCmd(b,i,pub){
 const foe=pub.six[b.sides[1-i].id].map(n=>b.dex.species.get(n));
 return 'team '+preview.choose(preview.encode(b.dex,b.sides[i].pokemon,foe),stock).order;
}
const alive=p=>p&&!/^0(?:\/| |$)/.test(p.hp);
function frac(p){const m=/^(\d+)\/(\d+)/.exec(p?.hp||'');return m?Math.min(1,m[1]/m[2]):1;}
function ruleCmd(b,i,legal,pub){
 const s=b.sides[i],active=pub.active,foe=b.sides[1-i].id;
 const edge=(type,species)=>{const sp=b.dex.species.get(species);return sp.exists&&b.dex.getImmunity(type,sp)?2**b.dex.getEffectiveness(type,sp):0;};
 const vals=new Map();
 function scorePart(part,slot){
  const key=slot+' '+part;if(vals.has(key))return vals.get(key);
  const [kind,n,...opts]=part.split(' ');let v=0;
  if(kind==='pass')v=-100;
  else if(kind==='switch'){
   const mon=s.pokemon[+n-1];v=(s.requestState==='switch'?2:-1)+mon.hp/mon.maxhp*.25;
   for(const f of ['a','b'].map(k=>active[foe+k]).filter(alive)){
    const off=b.dex.species.get(f.species).types||[];
    v-=.18*Math.max(0,...off.map(t=>edge(t,mon.species.id)));
   }
  }else{
   const m=b.dex.moves.get(s.activeRequest.active[slot].moves[+n-1].id),me=s.active[slot];
   const loc=Number(opts.find(z=>/^-?[12]$/.test(z))||0),targets=(loc>0?[active[foe+'ab'[loc-1]]]:['a','b'].map(k=>active[foe+k])).filter(alive);
   if(m.category==='Status')v=m.heal&&me.hp<me.maxhp*.4?.95:.03;
   else if(loc<0||!targets.length)v=-3;
   else{
    const spread=['allAdjacent','allAdjacentFoes'].includes(m.target);
    const hits=targets.map(f=>(m.basePower||55)/100*(me.hasType(m.type)?1.5:1)*edge(m.type,f.species)*(m.accuracy===true?1:(m.accuracy||100)/100));
    v=spread?hits.reduce((a,x)=>a+x,0)*(hits.length>1?.75:1):Math.max(...hits);
    if(m.id==='fakeout'&&me.activeMoveActions>0)v=-4;
    if((m.priority>0||m.id==='grassyglide'&&b.field.terrain==='grassyterrain'&&me.isGrounded())&&targets.some(f=>frac(f)<.3))v+=.45;
   }
   if(opts.some(t=>t.startsWith('mega')))v+=.08;
  }
  vals.set(key,v);return v;
 }
 let best=null,value=-Infinity;
 for(const cmd of legal){const v=cmd.split(', ').reduce((n,p,k)=>n+scorePart(p,k),0);if(v>value){value=v;best=cmd;}}
 return best;
}
async function human(b,i,legal,pub,ask,print){
 const s=b.sides[i];const get=async msg=>{const x=await ask(msg);return x==null||/^(quit|exit)$/i.test(x.trim())?null:x.trim();};
 if(s.requestState==='teampreview'){
  const own=s.activeRequest.side.pokemon;
  print('Your six:\n'+own.map((m,j)=>' '+(j+1)+'. '+m.details+' | '+[m.item,m.ability,...m.moves].filter(Boolean).join(' / ')).join('\n'));
  print('Opposing six: '+pub.six[b.sides[1-i].id].join(', '));
  for(;;){const v=await get('Choose four (first two lead, e.g. 3614): ');if(v===null)return null;
   const cmd='team '+v.replace(/[ ,]+/g,'');if(legal.includes(cmd))return cmd;print('Enter four distinct registration numbers from 1 to 6.');}
 }
 print((s.requestState==='switch'?(hasRevivalRequest(s)?'Revival Blessing selection':'Forced replacement'):'Turn '+b.turn)+' | '+Object.entries(pub.active).filter(([,p])=>!!p).map(([k,p])=>k+': '+p.species+' '+p.hp).join(' · '));
 print('Your remaining team: '+s.activeRequest.side.pokemon.map((m,k)=>(k+1)+'. '+m.ident.slice(4)+' '+m.condition).join(' | '));
 let parts=[],candidates=legal;const slots=candidates[0].split(', ').length;
 while(parts.length<slots){
  const slot=parts.length,options=[...new Set(candidates.map(cmd=>cmd.split(', ')[slot]))];
  if(options.length===1){if(options[0]!=='pass')print('Slot '+('AB'[slot]||slot)+' (automatic): '+desc(b,i,slot,options[0],pub));parts.push(options[0]);continue;}
  print('Slot '+('AB'[slot]||slot)+': '+(s.active[slot]?.name||'empty')+'\n'+options.map((p,k)=>(k+1)+'. '+desc(b,i,slot,p,pub)).join('\n'));
  const v=await get('Enter number'+(slot?' (back to change slot A)':'')+': ');if(v===null)return null;
  if(v.toLowerCase()==='back'){parts=[];candidates=legal;continue;}
  if(!/^[1-9]\d*$/.test(v)||Number(v)>options.length){print('Choose a displayed number.');continue;}
  parts.push(options[Number(v)-1]);candidates=candidates.filter(cmd=>cmd.split(', ')[slot]===parts[slot]);
 }
 return parts.join(', ');
}
const digest=lines=>crypto.createHash('sha256').update(JSON.stringify(lines)).digest('hex');
function report(b,steps,status){
 const lines=publicLines(b),fainted={trainer:0,kirlia:0},opening={trainer:[],kirlia:[]},faint_events=[];
 let turn=0;
 for(const l of lines){
  const [,kind,who,detail]=l.split('|');if(kind==='turn')turn=Number(who);
  const side=who?.startsWith('p1')?'trainer':who?.startsWith('p2')?'kirlia':null;
  if(kind==='switch'&&!turn&&side&&opening[side].length<2)opening[side].push(detail.split(',')[0]);
  if(kind==='faint'&&side){fainted[side]++;faint_events.push({turn,side,display:who.split(': ').slice(1).join(': ')});}
 }
 return {status,outcome:status!=='complete'?null:b.winner==='Trainer'?'win':b.winner==='Kirlia'?'loss':'draw',
  turns:b.turn,requests:steps.length,replacements:steps.filter(r=>r.phase.includes('switch')).length,
  opening,fainted,faint_events,transcript_sha256:digest(lines)};
}
function validateReplay(r){
 if(!r||r.version!==VERSION||r.format!==FORMAT||!Number.isInteger(r.seed)||r.seed<0||r.seed>65535||
   !known(r.opponent)||!Array.isArray(r.team)||r.team.length!==6||!Array.isArray(r.steps)||r.steps.length>MAX_REQUESTS||
   !['complete','quit','request-limit'].includes(r.report?.status))throw Error('Invalid offline replay header');
 if(r.steps.some(x=>!Array.isArray(x?.commands)||x.commands.length!==2||x.commands.some(c=>c!==null&&(typeof c!=='string'||c.length>120))||
   !Array.isArray(x.phase)||x.phase.length!==2))throw Error('Invalid replay decision row');
 return r;
}
async function run(o,{ask=async()=>null,print=()=>{},startModel=null}={}){
 const replay=o.replay?validateReplay(JSON.parse(read(o.replay))):null;
 if(o.save&&fs.existsSync(o.save))throw Error('Save path already exists; choose a new file');
 const owner=runtime(),seed=replay?.seed??o.seed,opp=replay?.opponent??o.opponent;
 const own=team(owner,replay?.team??(o.team?read(o.team):require('../src/python/kirlia/resources/md-practice.json').paste));
 const foe=team(owner,opponentTeam(opp)),registered=[own,foe],steps=[],guardOverrides=[];
 if(replay&&(replay.revision!==owner.runtime.revision||replay.opponent_hash!==digest(foe)))throw Error('Replay simulator or opposing preset differs');
 const b=new owner.sim.Battle({formatid:FORMAT,seed:[525,seed,733,(seed*419)%65536],send(){},
  p1:{name:'Trainer',team:structuredClone(own)},p2:{name:'Kirlia',team:structuredClone(foe)}});
 let lean=null,status=null,last=0;
 function show(){
  const lines=publicLines(b);for(const row of lines.slice(last)){
   const [,kind,...p]=row.split('|');if(!kind.startsWith('-')&&!['turn','move','cant','switch','drag','replace','swap','faint','win','tie','detailschange','upkeep'].includes(kind))continue;
   print(kind+': '+p.join(' | '));
  }last=lines.length;return board(lines);
 }
 try{
  if(o.lean)lean=await require('./offline_arena_lean.cjs').start(o);
  else if(!replay&&(o.actor||o['actor-first']||o['plan-challenger']||o['survival-challenger']))lean=await (startModel||(o['survival-challenger']?require('./practice_survival_bot.cjs'):o['plan-challenger']?require('./practice_progress_bot.cjs'):o.actor?require('./recovery_slot_remap_bot.cjs'):require('./recovery_actor.cjs')).start)(o);
  print('M-D local practice | seed '+seed+' | '+opp+(replay?' | saved match':o.lean?' | experimental lean opponent':o['survival-challenger']?' | experimental early survival':o['plan-challenger']?' | experimental two-turn progress challenger':o['actor-first']?' | actor with optional verification':o.actor?' | public actor':' | public-rule opponent'));
  while(!b.ended&&steps.length<MAX_REQUESTS){
   const pub=show(),phase=b.sides.map(s=>s.requestState||''),cmds=[null,null],row=replay?.steps[steps.length];
   if(replay&&!row){if(replay.report.status==='quit'){status='quit';break;}throw Error('Replay ends before terminal result');}
   if(replay&&JSON.stringify(row.phase)!==JSON.stringify(phase))throw Error('Replay phase mismatch');
   for(let i=0;i<2;i++){
    if(!phase[i]){if(row?.commands[i]!=null)throw Error('Recorded action for waiting seat');continue;}
    const turnStart=performance.now(),legal=arenaLegal(owner,b,i);
    const automatedMove=!replay&&(i===1||o['self-play'])&&phase[i]==='move';
    const policyMenu=automatedMove?singleProtectMenu(b.sides[i].activeRequest,legal):legal;
    let c;
    if(replay)c=row.commands[i];
    else if(!i&&!o['self-play'])c=await human(b,i,legal,pub,ask,print);
    else if(phase[i]==='teampreview')c=i===1&&o['opponent-bring']?'team '+o['opponent-bring']:previewCmd(b,i,pub);
    else if(lean&&i===(lean.i??1)&&phase[i]==='move')c=await lean.choose(b,registered,steps.length,turnStart,policyMenu);
    else c=ruleCmd(b,i,policyMenu,pub);
    if(c===null&&!i&&!replay&&!o['self-play']){status='quit';break;}
    if(!legal.includes(c))throw Error((replay?'Replay':'Policy')+' produced an illegal native command at request '+steps.length);
    // Legacy planners may return a native choice from their own unfiltered
    // menu. Use a permitted rule fallback; never silently accept two guards.
    if(policyMenu!==legal&&!policyMenu.includes(c)){
     const proposed=c;
     c=ruleCmd(b,i,policyMenu,pub);
     if(!policyMenu.includes(c))throw Error('No permitted offline policy fallback');
     guardOverrides.push({turn:b.turn,revision:steps.length,seat:b.sides[i].id,proposed,submitted:c});
     print('Turn '+b.turn+' '+b.sides[i].id+': replaced a double Protect proposal with a legal practice fallback.');
    }
    cmds[i]=c;
   }
   if(status)break;
   for(let i=0;i<2;i++)if(phase[i]&&!b.choose(b.sides[i].id,cmds[i]))throw Error('Native resolver rejected validated joint command');
   steps.push({phase,commands:cmds});
  }
  show();status=status||(b.ended?'complete':'request-limit');
  const result=report(b,steps,status);
  if(replay&&(replay.steps.length!==steps.length||JSON.stringify(result)!==JSON.stringify(replay.report)))throw Error('Replay did not reproduce the recorded result');
  print('Postgame: '+(result.outcome||status)+' | '+result.turns+' turns | '+result.replacements+' replacement requests | fainted: Trainer '+result.fainted.trainer+', Kirlia '+result.fainted.kirlia);
  if(result.opening.trainer.length)print('Opening: '+result.opening.trainer.join(' + ')+' vs '+result.opening.kirlia.join(' + '));
  if(result.faint_events.length)print('Faints: '+result.faint_events.map(e=>'T'+e.turn+' '+e.side+' '+e.display).join('; '));
  if(lean){const st=lean.stats;print((o.lean?'Lean opponent':o['survival-challenger']?'Survival challenger':o['plan-challenger']?'Progress challenger':o.actor?'Public actor':'Actor-first')+': '+st.computed+' computed / '+st.fallback+' fallback decisions');
   if(st.first_ms){const p95=a=>a.length?Math.ceil([...a].sort((a,b)=>a-b)[Math.ceil(.95*a.length)-1])+' ms':'unavailable';
    print('Postgame timing: first valid p95 '+p95(st.first_ms)+', final p95 '+p95(st.final_ms)+'; '+st.refined+' revised; '+st.expired+' expired');}
  }
  if(guardOverrides.length)print('Practice constraint replacements: '+guardOverrides.length+' double Protect proposal(s); separate from model/deadline fallbacks.');
  if(o.save){const record={version:VERSION,revision:owner.runtime.revision,format:FORMAT,seed,opponent:opp,opponent_hash:digest(foe),team:own,steps,report:result,
   practice_constraints:{single_protect:{override_count:guardOverrides.length,overrides:guardOverrides}}};
   if(lean?.journal)record.offline_policy={schema:1,controller:lean.controller??(o['survival-challenger']?'survival-challenger':o['plan-challenger']?'progress-challenger':o['actor-first']?'actor-first':'public-actor'),side:o['bot-side']||'opponent',setup:lean.setup,decisions:lean.journal};
   fs.writeFileSync(o.save,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});print('Saved local replay: '+o.save);}
  if(replay)print('Replay verified against the pinned simulator.');
  return result;
 }finally{b.destroy();if(lean)await lean.close();}
}
async function main(){
 const o=parse(process.argv.slice(2));if(o.help)return console.log(HELP);if(o.list)return console.log([...PRESET.keys(),...RATED,...PANEL].join('\n'));
 let rl=null;
 const ask=async p=>{
  if(!rl){const reader=createInterface({input:process.stdin,crlfDelay:Infinity});rl={reader,iter:reader[Symbol.asyncIterator]()};}
  process.stdout.write(p);const v=await rl.iter.next();return v.done?null:v.value;
 };
 try{await run(o,{ask,print:s=>console.log(String(s).split('\n').map(clean).join('\n'))});}finally{rl?.reader.close();}
}
module.exports={run,parse,ratedTeam,validateReplay,board,publicLines,ruleCmd,previewCmd,desc,human,runtime,team,FORMAT};
if(require.main===module)main().catch(e=>{console.error('Offline battle: '+clean(e.message));process.exitCode=1;});
