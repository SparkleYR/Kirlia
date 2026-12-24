'use strict';
// Fresh standalone-only public-state reconstruction. The ONLY engine-side
// object consumed is the controller's own Side. No opponent Side, hidden team,
// RNG or phone/capture state is consulted.
const {guess}=require('./bench_public_view.cjs');
const {publicLines,board}=require('./offline_arena.cjs');
const id=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const slot=x=>/^(p[12][ab]):/.exec(String(x||''))?.[1];
// In both pinned Champions engines a positive HP bar floors at 1/100;
// the only native zero is '0 fnt'. A bare/rounded zero is not a death event.
const condition=x=>/^(?:0 fnt|[1-9]\d*\/[1-9]\d*[gyr]?(?: [a-z]+)?)$/.test(x);
const fraction=x=>{const [a,b]=x.split(' ')[0].split('/');return Number(a)/parseInt(b,10);};
const fields=new Set(['trickroom','magicroom','wonderroom','gravity','watersport','mudsport','fairylock']);
const terrains=new Set(['grassyterrain','electricterrain','mistyterrain','psychicterrain']);
const changes=new Set(['skillswap','entrainment','roleplay','simplebeam','worryseed','mummy','lingeringaroma','wanderingspirit','receiver','powerofalchemy','trace']);
const guardHistory=require('./practice_guard_history.cjs');
const stats=new Set(['atk','def','spa','spd','spe','accuracy','evasion']);
function normalize(lines){
 if(!Array.isArray(lines)||lines.some(l=>typeof l!=='string'||l.startsWith('|split|')))throw Error('Complete spectator prefix required');
 const alias={p1a:'p1a',p1b:'p1b',p2a:'p2a',p2b:'p2b'},raw={},out=[],issues=[];
 const rename=v=>v.replace(/^((?:\[[^\]]+\] )?)(p[12][ab])(:.*)$/,(_,p,k,t)=>p+alias[k]+t);
 const hp=(who,x)=>{const r=raw[slot(who)];if(r)r.hp=x;};
 for(const line of lines){
  const f=line.split('|'),[,kind,who,what,extra]=f,k=slot(who);
  if(kind==='swap'){
   if(!k||!/^[01]$/.test(what)){issues.push('ambiguous public swap');continue;}
   const j=k.slice(0,2)+'ab'[+what];[alias[k],alias[j]]=[alias[j],alias[k]];[raw[k],raw[j]]=[raw[j],raw[k]];continue;
  }
  if(k&&['switch','drag','replace'].includes(kind)){
   if(!condition(extra))issues.push('unsupported native HP condition');
   raw[k]={species:id(what?.split(',')[0]),hp:extra};
  }
  if(k&&['detailschange','-formechange'].includes(kind)&&raw[k])raw[k].species=id(what?.split(',')[0]);
  if(k&&kind==='faint')hp(who,'0 fnt');
  if(['-damage','-heal','-sethp'].includes(kind)){
   const pairs=[];let j=2;
   while(slot(f[j])){
    if(!condition(f[j+1])){issues.push('unsupported native HP condition');break;}
    pairs.push([f[j],f[j+1]]);hp(f[j],f[j+1]);j+=2;
   }
   if(pairs.length>1){for(const pair of pairs)out.push(['',kind,...pair,...f.slice(j)].map(rename).join('|'));continue;}
  }
  out.push(f.map(rename).join('|'));
 }
 return {lines:out,raw,issues};
}
function reduce(dex,lines,seat,ownTeam){
 const own='p'+(seat+1),roster=new Map(ownTeam.map(m=>[id(m.species),m])),slots={},records={p1:{},p2:{}},effects={},sides={p1:{},p2:{}},pairs={},issues=[];
 let turn=0,last=null,foeMega=false;const pendingSash=new Set();
 const native=sp=>new Set(Object.values(dex.species.get(sp).abilities||{}).map(id));
 const get=x=>slots[slot(x)],gas=()=>Object.values(slots).some(r=>r?.gas);
 const fresh=(r,entry)=>Object.assign(r,{entry,entryActions:0,slotMutation:false,active:true,boosts:{},volatiles:{},lost:null,suppressed:false,replaced:false,gas:false,embargo:false,guardTurn:null,guardChain:0,last_move:null,actionTurn:null});
 const setAbility=(r,a,proof,replaced=false)=>{
  if(!r||!a||!dex.abilities.get(a).exists)return;
  a=id(a);if(r.ability&&r.ability!==a)r.lost=null;
  r.ability=a;r.ability_evidence=proof;r.replaced||=replaced||!native(r.species).has(a);
  if(r.replaced)r.lost=null;else if(native(r.species).has(a))r.registeredAbility=a;
 };
 const clearLink=(key,r)=>{const p=pairs[key];if(p&&(p.host===r||p.partner===r))delete pairs[key];};
 const depart=(r,side)=>{if(!r)return;delete r.sashOne;pendingSash.delete(r);guardHistory.clear(r);r.active=false;r.entry=null;r.entryActions=null;r.last_move=null;r.boosts={};r.volatiles={};r.lost=null;r.gas=false;r.suppressed=false;r.replaced=false;r.ability=r.registeredAbility||null;r.ability_evidence=r.ability?'known registration or prior reveal':null;clearLink(side,r);};
 const health=(r,v,kind)=>{
  if(!r)return;
  const pending=pendingSash.delete(r);delete r.sashOne;
  if(!condition(v)){issues.push('unsupported native HP condition');return;}
  r.fainted=v==='0 fnt';r.hp=r.fainted?0:fraction(v);
  r.status=r.fainted?null:v.split(' ')[1]||null;
  // 1/100 by itself is an interval. Only an actual, untagged Sash
  // activation followed by that survivor's damage on this move proves 1 HP.
  if(pending&&kind==='-damage'&&v.startsWith('1/'))r.sashOne=true;
 };
 const start=(key,name,durations)=>effects[key]={id:name,remaining:durations,ticks:0};
 const tick=()=>{for(const r of [...Object.values(effects),...Object.values(sides.p1),...Object.values(sides.p2)])if(r.remaining)r.ticks++;};
 const modify=(r,n,v,k)=>{
  if(!r||!stats.has(n)||!Number.isInteger(+v))return;
  r.boosts[n]=Math.min(6,Math.max(-6,k==='-setboost'?+v:(r.boosts[n]||0)+(k==='-boost'?1:-1)*+v));
 };
 for(const line of lines){
  const f=line.split('|'),[,k,who,what,extra,...tail]=f,pos=slot(who),side=pos?.slice(0,2);let r=slots[pos];
  if(['move','cant','turn','upkeep'].includes(k))pendingSash.clear();
  if(k==='turn'){turn=+who;last=null;continue;}if(k==='upkeep'){
   tick();last=null;
   for(const rec of new Set(Object.values(slots))){
    const lock=rec?.volatiles?.encore;
    if(lock?.remaining)lock.remaining=lock.remaining.map(x=>Math.max(0,x-1));
   }
   continue;
  }
  if(pos&&['switch','drag','replace','detailschange','-formechange'].includes(k)){
   const species=id(what?.split(',')[0]);if(!species||!dex.species.get(species).exists){issues.push('unknown public form');continue;}
   const ours=side===own,known=ours?roster.get(species):null;
   if(['switch','drag','replace'].includes(k)){
    if(k==='replace'){
     // Never transfer a disguise's item, move or ability into a revealed mon.
     // Remove this appearance from the seen-four count when it only represented the disguise.
     if(r)delete records[side][r.species];depart(r,side);
     r={species,hp:1,moves:[],item:known?id(known.item):null,registeredAbility:known?id(known.ability):null};
     records[side][species]=r;fresh(r,null);r.replaced=true;r.entryActions=null;issues.push('Illusion identity was revealed; prior occupancy is not verified');
    }else{
     depart(r,side);r=records[side][species]??={species,hp:1,moves:[],item:known?id(known.item):null,registeredAbility:known?id(known.ability):null};
     fresh(r,turn);r.ability=r.registeredAbility??null;r.ability_evidence=r.ability?'known registration or prior reveal':null;
    }
    health(r,extra);slots[pos]=r;last=null;
   }else if(r&&species!==r.species){
    delete records[side][r.species];r.species=species;records[side][species]=r;
    r.ability=null;r.registeredAbility=null;r.ability_evidence=null;r.replaced=false;r.lost=null;
    const allowed=native(species);if(allowed.size===1){r.ability=[...allowed][0];r.registeredAbility=r.ability;r.ability_evidence='observed native form implies single ability';}
    if(!ours&&dex.species.get(species).isMega)foeMega=true;
   }
  }
  const origin=k==='move'?f.slice(5).find(v=>v.startsWith('[from] ')):null;
  // A locked repeat or intercepted Pursuit is a native move action, not a
  // called moveslot. Sleep Talk's nested move, for example, uses no extra
  // action. Dancer DOES spend a native move action but not PP or lastMove.
  if(r&&(k==='-transform'||k==='-start'&&what==='Mimic'||k==='-activate'&&what==='move: Sketch'))r.slotMutation=true;
  const ordinary=k==='move'&&(!origin||['[from] lockedmove','[from] Pursuit'].includes(origin));
  if(r&&ordinary){
   r.last_move=id(what);r.moveTurn=turn;
   if(!r.moves.includes(r.last_move))r.moves.push(r.last_move);
   if(!r.slotMutation&&r.last_move!=='struggle'){
    r.witnessedSlots??=[];if(!r.witnessedSlots.includes(r.last_move))r.witnessedSlots.push(r.last_move);
   }
   last={r,move:r.last_move};
  }
  if(r&&(ordinary||k==='cant'||origin==='[from] ability: Dancer')){
   // Exact count from a known switch/drag; after an ambiguous identity
   // reveal, a later observed attempt proves at least one, never zero.
   r.entryActions=(r.entryActions??0)+1;
  }
  if(r&&(k==='cant'||ordinary)){
   const lock=r.volatiles.encore;
   // A natural action or denial after the activation corroborates that a
   // move was queued; a zero lower bound later remains conditional on the
   // absence of a public end. Don't infer this from called moves.
   if(lock?.turn===turn&&r.actionTurn!==turn)lock.remaining=[3,3];
   r.actionTurn=turn;
  }
  if(r&&['-damage','-heal','-sethp'].includes(k))health(r,what,k);
  if(r&&k==='faint'){r.hp=0;r.fainted=true;depart(r,side);}
  if(r&&k==='-status')r.status=what;if(r&&k==='-curestatus')r.status=null;
  if(r&&k==='-mega'){if(side!==own)foeMega=true;if(extra)r.item=id(extra);}
  if(r&&k==='-item'){r.item=id(what);r.lost=null;}
  if(r&&k==='-enditem'){
   if(r.active&&r.hp===1&&id(what)==='focussash'&&f.length===4)pendingSash.add(r);
   r.item='';const cause=f.slice(4).find(x=>x.startsWith('[from] '));
   const supported=!cause||['fromgem','fromstealeat','frommovefling','frommoveknockoff','frommovecorrosivegas','frommoveincinerate','frommovetrick','frommoveswitcheroo','frommovethief','frommovecovet','fromabilitypickpocket','fromabilitymagician'].includes(id(cause));
   r.lost=supported&&r.active&&!r.suppressed&&!r.replaced&&!gas()?{turn,source:'observed current-entry item loss; Unburden depends on modeled ability'}:null;
  }
  if(r&&k==='-ability'){
   const replaced=f.slice(4).some(x=>/^\[from\] (?:move|ability): /.test(x)&&changes.has(id(x.replace(/^\[from\] (?:move|ability): /,''))));
   setAbility(r,what,'explicit public ability event',replaced);
   if(id(what)==='neutralizinggas'){r.gas=true;for(const x of Object.values(slots))x.lost=null;}
  }
  if(r&&k==='-endability'){r.suppressed=true;r.lost=null;}
  if(r&&['-start','-end'].includes(k)){
   const n=id(what?.replace(/^move: /,''));
   if(n==='gastroacid'){r.suppressed=k==='-start';r.lost=null;}
   else if(n==='embargo')r.embargo=k==='-start';
   if(n==='abilityneutralizinggas'&&k==='-end')r.gas=false;
   if(k==='-start'){
    r.volatiles[n]=n==='encore'?{turn,source:'spectator-lock',move:r.last_move,
     remaining:r.actionTurn===turn?[4,4]:[3,4]}:{turn};
   }else delete r.volatiles[n];
  }
  if(r&&k==='-activate'&&['skillswap','moveskillswap','abilitymummy','abilitylingeringaroma','abilitywanderingspirit'].includes(id(what))){
   const of=f.slice(4).find(x=>x.startsWith('[of] ')),target=of?get(of.slice(5)):get(extra);
   if(id(what).endsWith('skillswap')){
    const incoming=extra&&!extra.startsWith('[')?extra:target?.ability;
    const outgoing=tail[0]&&!tail[0].startsWith('[')?tail[0]:r.ability;
    if(incoming)setAbility(r,incoming,'explicit public Skill Swap',true);else{r.ability=null;r.replaced=true;r.lost=null;}
    if(target){if(outgoing)setAbility(target,outgoing,'explicit public Skill Swap',true);else{target.ability=null;target.replaced=true;target.lost=null;}}
   }else if(target){target.replaced=true;target.ability=null;target.lost=null;}
  }
  if(r)guardHistory.observe(r,k,what,turn);
  if(r&&['-boost','-unboost','-setboost'].includes(k))modify(r,what,extra,k);
  if(r&&k==='-clearboost')r.boosts={};
  if(r&&k==='-clearnegativeboost')for(const st of Object.keys(r.boosts)){if(r.boosts[st]<0)delete r.boosts[st];}
  if(r&&k==='-clearpositiveboost')for(const st of Object.keys(r.boosts)){if(r.boosts[st]>0)delete r.boosts[st];}
  if(k==='-clearallboost')for(const rr of Object.values(slots))rr.boosts={};
  if(r&&['-copyboost','-swapboost','-invertboost'].includes(k)){
   const other=get(what),list=extra&&!extra.startsWith('[')?extra.split(',').map(x=>x.trim()).filter(x=>stats.has(x)):[...stats];
   if(k==='-invertboost')for(const st of Object.keys(r.boosts))r.boosts[st]=-r.boosts[st];
   else if(other){for(const st of list){let prior=r.boosts[st]||0;r.boosts[st]=other.boosts[st]||0;if(k==='-swapboost')other.boosts[st]=prior;}}
   else issues.push('unverified public stage transfer');
  }
  if(k==='-activate'&&id(what)==='abilitycommander'&&r){
   const of=f.slice(4).find(x=>x.startsWith('[of] ')),host=of?get(of.slice(5)):null;
   if(host&&host!==r&&slot(of.slice(5))?.slice(0,2)===side&&dex.species.get(r.species).baseSpecies==='Tatsugiri'&&dex.species.get(host.species).baseSpecies==='Dondozo'){
    pairs[side]={host,partner:r};setAbility(r,'commander','observed Commander activation');
   }else issues.push('unverified Commander source/host');
  }
  if(r&&k==='-end'&&['commanding','commanded'].includes(id(what?.replace(/^move: /,''))))clearLink(side,r);
  if(k==='-fieldstart'||k==='-fieldend'||k==='-weather'){
   const name=id(who?.replace(/^move: /,'')),key=k==='-weather'?'weather':terrains.has(name)?'terrain':name;
   if(k==='-weather'&&what==='[upkeep]')continue;
   if(k==='-fieldend'||k==='-weather'&&name==='none'){if(key==='weather'||effects[key]?.id===name)delete effects[key];continue;}
   const of=f.slice(3).find(x=>x.startsWith('[of] ')),from=f.slice(3).find(x=>x.startsWith('[from] ability: ')),setter=of?get(of.slice(5)):last?.move===name?last.r:null;
   if(setter&&from)setAbility(setter,from.slice(16),'public field-setting ability');
   if(key==='terrain'||key==='weather'){
    const extender=key==='terrain'?'terrainextender':({sunnyday:'heatrock',raindance:'damprock',sandstorm:'smoothrock',snow:'icyrock'})[name];
    const disabled=!!effects.magicroom||setter?.embargo;
    const duration=setter&&(disabled||setter.item!==null&&setter.item!==extender)?[5,5]:setter?.item===extender&&setter.ability&&!['klutz'].includes(setter.ability)&&!setter.suppressed&&!setter.replaced&&!gas()?[8,8]:[5,8];
    if(extender)start(key,name,duration);else effects[key]={id:name};
   }else if(fields.has(name)){const n=(name==='fairylock'?2:5)+(f.includes('[persistent]')?2:0);start(key,name,[n,n]);}
  }
  if(k==='-sidestart'||k==='-sideend'){
   const key=who?.slice(0,2),name=id(what?.replace(/^move: /,''));if(!sides[key])continue;
   if(k==='-sideend')delete sides[key][name];else if(name==='tailwind'){const n=4+(f.includes('[persistent]')?2:0);sides[key][name]={id:name,ticks:0,remaining:[n,n]};}
   else if(['reflect','lightscreen','auroraveil'].includes(name)){
    const setter=last?.move===name&&Object.entries(slots).some(([pos,v])=>pos.startsWith(key)&&v===last.r)?last.r:null;
    const disabled=!!effects.magicroom||setter?.embargo||setter?.ability==='klutz'&&!setter.suppressed&&!gas();
    const duration=setter&&(disabled||setter.item!=null&&setter.item!=='lightclay')?[5,5]:
     setter?.item==='lightclay'&&(setter.suppressed||gas()||setter.ability&&setter.ability!=='klutz')?[8,8]:[5,8];
    sides[key][name]={id:name,ticks:0,remaining:duration};
   }
   else if(['safeguard','mist','luckychant'].includes(name))sides[key][name]={id:name,ticks:0,remaining:[5,5]};
   else if(['stealthrock','spikes','toxicspikes','stickyweb'].includes(name))sides[key][name]={id:name,layers:Math.min(name==='spikes'?3:name==='toxicspikes'?2:1,(sides[key][name]?.layers||0)+1)};
  }
 }
 function timed(group){
  const result={};for(const [k,r] of Object.entries(group)){
   const rem=r.remaining?.map(n=>n-r.ticks).filter(n=>n>0);
   if(r.remaining&&!rem?.length){issues.push('expired '+k+' lacks public end');continue;}
   result[k]={id:r.id,...(rem?{remaining:[Math.min(...rem),Math.max(...rem)]}:{}),...(r.layers?{layers:r.layers}:{})};
  }return result;
 }
 return {turn,records,slots,field:timed(effects),sides: {own:timed(sides[own]),opponent:timed(sides['p'+(2-seat)])},pairs,issues,foeMega};
}
function menuPub(side,pub){
 const active={...pub.active};
 for(const [n,m] of side.active.entries())if(m&&!m.fainted){
  const k=side.id+'ab'[n];active[k]={...active[k],species:m.species.name||m.species.id,hp:m.hp+'/'+m.maxhp};
 }
 return {...pub,active};
}
function buildSample({b,i,ownTeam,revision,lines=publicLines(b)}){
 if(![0,1].includes(i)||!Array.isArray(ownTeam)||ownTeam.length!==6)throw Error('Expected own registered six');
 const own=b.sides[i],dex=b.dex,ownID=own.id,foeID='p'+(2-i),normalized=normalize(lines),pub=board(lines);
 if(normalized.issues.length)return {sample:null,pub,unsupported:normalized.issues.join('; ')};
 // The board helper may not handle every dual-target HP combination. Restore
 // the actual spectator positions/HP directly; preserve its six/name display.
 for(const [k,r] of Object.entries(normalized.raw))if(r)pub.active[k]={...pub.active[k],species:r.species,hp:r.hp};
 const view=reduce(dex,normalized.lines,i,ownTeam);
 const visible=['a','b'].map(x=>normalized.raw[foeID+x]).filter(r=>r&&!/^0(?:\/| |$)/.test(r.hp||'')).map(r=>r.species);
 if(!visible.length||new Set(visible).size!==visible.length||visible.some(sp=>!view.records[foeID][sp]||view.records[foeID][sp].fainted))return {sample:null,pub,unsupported:'ambiguous visible active identities'};
 const preview=pub.six[foeID].map(id);
 const spAllowed=sp=>new Set(Object.values(dex.species.get(sp).abilities||{}).map(id));
 let unsupported=[...view.issues];
 const encoded=m=>({species:m.species.id,item:m.item,ability:m.ability,nature:m.set.nature,evs:{...m.set.evs},
   moves:m.moveSlots.map(x=>x.id),move_pp:Object.fromEntries(m.moveSlots.map(x=>[x.id,x.pp]))});
 const act=own.active.filter(m=>m&&!m.fainted),bench=own.pokemon.filter(m=>!m.isActive&&!m.fainted);
 const oppRecords=view.records[foeID],foeSeen=Object.values(oppRecords);
 const hypothetical=r=>{
  const allowed=spAllowed(r.species),legalAbility=r.ability&&allowed.has(r.ability)?r.ability:null;
  const out=guess(dex,r.species,{moves:r.moves||[],ability:legalAbility,item:r.item||null,item_active:r.item===''?false:r.item==null?null:true},preview);
  if(r.suppressed){out.ability='noability';unsupported.push('public opposing ability suppression: retain actor only');}
  else if(r.ability&&r.ability_evidence){out.ability=r.ability;if(r.replaced)unsupported.push('public opposing ability replacement: retain actor only');}
  else if(!allowed.has(id(out.ability)))out.ability=[...allowed][0]||'noability';
  if(!allowed.has(id(out.ability))&&!r.suppressed&&out.ability!==r.ability)throw Error('Unverified opponent native ability');
  return out;
 };
 // An alternate form cannot be an extra independent member under M-D
 // Species Clause. Never fabricate a switch or erase a real seen record.
 const families=foeSeen.map(r=>id(dex.species.get(r.species).baseSpecies));
 if(new Set(families).size!==families.length)return {sample:null,pub,unsupported:'ambiguous same-species roster identities'};
 const opponent=visible.map(sp=>hypothetical(oppRecords[sp]));
 let reserves=foeSeen.filter(r=>!r.fainted&&!visible.includes(r.species));
 if(reserves.length>4-visible.length){unsupported.push('ambiguous seen-four history');reserves=reserves.slice(0,4-visible.length);}
 const scenario={use_actor:true,own:act.map(encoded),opponent,bench:{own:bench.map(encoded),opponent:reserves.map(hypothetical)},
  allow_mega:{own:!own.pokemon.some(m=>m.species.isMega),opponent:!view.foeMega},known_four:{own:true,opponent:foeSeen.length===4&&!unsupported.length}};
 const ownRec=Object.fromEntries(own.pokemon.map(m=>{
  const r={hp:m.hp/m.maxhp,status:m.status,boosts:{...m.boosts},fainted:m.fainted,confirmed_faint:m.fainted,last_move:m.lastMove?.id,active_turns:m.activeMoveActions,
   item_active:!!m.item,volatiles:Object.fromEntries(Object.keys(m.volatiles||{}).map(k=>[k,{}]))};
  if(m.volatiles?.encore){
   const lock=m.volatiles.encore;
   r.volatiles.encore={move:lock.move,remaining:[lock.duration,lock.duration],source:'native-own'};
  }
  if(!m.item&&m.isActive&&!m.fainted&&m.volatiles?.unburden)r.volatiles.itemlost={turn:view.turn,source:'own active native Unburden'};
  if(m.ignoringAbility?.()&&m.volatiles?.gastroacid){unsupported.push('own public ability suppression: retain actor only');const row=[...scenario.own,...scenario.bench.own].find(x=>x.species===m.species.id);if(row)row.ability='noability';}
  const state=view.records[ownID][m.species.id];
  if(state?.guardTurn===view.turn-1){r.protected_turn=state.guardTurn;r.protect_chain=state.guardChain;}
  return [m.species.id,r];
 }));
 const oppRec=Object.fromEntries(foeSeen.map(r=>{
  const x={moves:[...r.moves],hp:r.hp,status:r.status,boosts:{...r.boosts},fainted:!!r.fainted,confirmed_faint:!!r.fainted,was_active:true,
   // A Commander pass is not an attempted move. A fresh switch may sit
   // for several turns before taking its first action; wall time is not proof.
   volatiles:{...r.volatiles},last_move:r.last_move,active_turns:r.entryActions,
   witnessed_slots:r.witnessedSlots??[],copied_slots:!!r.slotMutation&&r.active,
   entry_action_state:!r.active?'inactive':r.entryActions===null?'unknown':r.entryActions===0?'fresh':'spent',
   item_active:r.item===null?null:r.item!==''};
  if(r.sashOne)x.one_hp_from_sash=true;
  if(r.item!==null)x.item=r.item;if(r.ability&&r.ability_evidence){x.ability=r.ability;x.ability_evidence=r.ability_evidence;}
  if(r.suppressed)x.ability_suppressed=true;if(r.replaced)x.ability_replaced=true;
  const lock=x.volatiles.encore;
  if(lock?.remaining){
   const [lo,hi]=lock.remaining;
   if(!hi||!lock.move)unsupported.push('unverified public Encore lock');
   x.volatiles.encore={...lock,remaining:[Math.max(1,lo),hi]};
  }
  if(r.lost&&r.active&&!r.fainted)x.volatiles.itemlost={...r.lost};
  if(r.guardTurn===view.turn-1){x.protected_turn=r.guardTurn;x.protect_chain=r.guardChain;}
  return [r.species,x];
 }));
 const interactions={};
 for(const [side,p] of Object.entries(view.pairs)){
  const key=side===ownID?'own':'opponent',ids=scenario[key].map(m=>m.species);
  if(!p.host.fainted&&!p.partner.fainted&&p.host.active&&p.partner.active&&ids.includes(p.host.species)&&ids.includes(p.partner.species))
   interactions[key]={host:p.host.species,partner:p.partner.species,turn:view.turn,source:'public Commander activation'};
  else unsupported.push('public Commander link incompatible with current active identities');
 }
 const ledger={turn:view.turn,field:view.field,sides:view.sides,pokemon:{own:ownRec,opponent:oppRec},interactions};
 const public_ability_options=Object.fromEntries([...new Set([...preview,...Object.keys(oppRec)])].map(sp=>[sp,[...spAllowed(sp)]]));
 const public_species_families=Object.fromEntries(Object.keys(public_ability_options).map(sp=>[sp,id(dex.species.get(sp).baseSpecies)]));
 const sample={public_species_families,id:'offline-recovery-'+revision,scenario,ledger,own_team:ownTeam,opponent_preview:preview,seconds_remaining:18,public_ability_options};
 return {sample,pub,unsupported:unsupported.length?[...new Set(unsupported)].join('; '):null};
}
function correctForecast(request,sample){
 // The verified forecast may add unknown opposing builds but must not erase
 // any public current-state fact or known own current move/identity.
 if(!request?.joint||!Array.isArray(request.scenarios)||!request.scenarios.length||request.ledger?.turn!==sample.ledger.turn)return null;
 const expected=Object.fromEntries(['own','opponent'].map(k=>[k,sample.scenario[k].map(m=>m.species)]));
 const ledger=structuredClone(request.ledger);
 for(const side of ['own','opponent']){
  if(!ledger.pokemon?.[side])return null;
  for(const sp of expected[side])if(!ledger.pokemon[side][sp]||!sample.ledger.pokemon[side][sp])return null;
  for(const [sp,known] of Object.entries(sample.ledger.pokemon[side])){
   const row=ledger.pokemon[side][sp];if(!row)continue;
   if(side==='own')Object.assign(row,structuredClone(known));
   else{
    for(const k of ['hp','status','boosts','fainted','confirmed_faint','was_active','last_move','protected_turn','protect_chain','item_active','ability','ability_evidence','ability_suppressed','ability_replaced'])if(known[k]!==undefined&&known[k]!==null)row[k]=structuredClone(known[k]);
    // Unknown occupancy must not inherit the forecaster's optimistic zero.
    row.active_turns=known.active_turns;
    // A new entry has no last move for Encore/Choice locking even if the
    // mon demonstrated that move before switching. Retain its moveset.
    if(known.entry_action_state==='fresh'&&known.last_move==null){
     row.last_move=null;delete row.last_move_turn;
    }
    if(known.entry_action_state)row.entry_action_state=known.entry_action_state;
    row.status=known.status??null;
    if(known.volatiles)row.volatiles=structuredClone(known.volatiles);
    if(known.item!==undefined)row.item=known.item;
    if(known.item_active===false)row.item_active=false;
   }
   if(known.one_hp_from_sash)row.one_hp_from_sash=true;else delete row.one_hp_from_sash;
   // A complete simulator prefix disproves a stale chain on EITHER side.
   for(const k of ['protected_turn','protect_chain'])if(known[k]===undefined)delete row[k];
  }
 }
 ledger.field=structuredClone(sample.ledger.field);ledger.sides=structuredClone(sample.ledger.sides);ledger.interactions=structuredClone(sample.ledger.interactions);
 const worlds=[];
 for(const world of request.scenarios){
  const fixed={...world,bench:{...world.bench},allow_mega:sample.scenario.allow_mega};
  for(const side of ['own','opponent']){
   const rows=world[side];if(!Array.isArray(rows)||rows.length!==expected[side].length||new Set(rows.map(r=>id(r.species))).size!==rows.length)return null;
   if(expected[side].some(sp=>!rows.some(r=>id(r.species)===sp)))return null;
   if(side==='own'){
    fixed.own=sample.scenario.own.map(r=>({...rows.find(x=>id(x.species)===r.species),...structuredClone(r)}));
    const bench=world.bench?.own||[],want=sample.scenario.bench.own;
    if(bench.length!==want.length||new Set(bench.map(r=>id(r.species))).size!==bench.length||want.some(r=>!bench.some(x=>id(x.species)===r.species)))return null;
    fixed.bench.own=want.map(r=>({...bench.find(x=>id(x.species)===r.species),...structuredClone(r)}));
   }else{
    const fix=r=>{const sp=id(r.species),known=sample.ledger.pokemon.opponent[sp],out={...r};
      if(known){
       // Forecasts may rank a registered set with four plausible moves but
       // discard a move already publicly demonstrated by this same identity.
       // The independently constructed public set filters called moves,
       // Struggle and moves outside the species's native learnset.
       const seed=[...sample.scenario.opponent,...sample.scenario.bench.opponent].find(m=>m.species===sp);
       if(known.copied_slots)return null;
       const witnessed=(known.witnessed_slots||[]).filter(m=>seed?.moves.includes(m));
       const lock=known.volatiles?.encore?.move;
       if(!Array.isArray(r.moves)||r.moves.length>4||new Set(r.moves).size!==r.moves.length)return null;
       if(lock&&(!witnessed.includes(lock)||r.move_pp?.[lock]===0))return null;
       const missing=witnessed.filter(m=>!r.moves.includes(m));
       if(missing.length){
        const retained=[...r.moves];while(retained.length+missing.length>4){
         const j=retained.findLastIndex(m=>!witnessed.includes(m));if(j<0)return null;retained.splice(j,1);
        }
        out.moves=retained.concat(missing);
        if(r.move_pp)out.move_pp=Object.fromEntries(Object.entries(r.move_pp).filter(([m])=>retained.includes(m)));
       }
      }
      if(known?.ability_evidence&&known.ability)out.ability=known.ability;if(known?.item_active===false)out.item='';
      else if(known?.item_active===true&&known.item)out.item=known.item;return out;};
    fixed.opponent=expected.opponent.map(sp=>fix(rows.find(x=>id(x.species)===sp)));fixed.bench.opponent=(world.bench?.opponent||[]).map(fix);
    const modeled=[...fixed.opponent,...fixed.bench.opponent];if(modeled.some(row=>!row))return null;
    const ids=new Set(modeled.map(row=>id(row.species)));
    const seen=Object.keys(sample.ledger.pokemon.opponent);
    if(new Set([...seen,...ids]).size>4||sample.scenario.bench.opponent.some(row=>!ids.has(id(row.species))))return null;
    const used=new Set(Object.entries(sample.ledger.pokemon.opponent).filter(([,v])=>v.fainted).map(([sp])=>sample.public_species_families?.[sp]));
    for(const row of [...fixed.opponent,...fixed.bench.opponent]){
     const sp=id(row.species),allowed=sample.public_ability_options?.[sp];
     const family=sample.public_species_families?.[sp];
     if(!family||used.has(family)||sample.ledger.pokemon.opponent[sp]?.fainted)return null;
     used.add(family);
     if(!Array.isArray(allowed)||!allowed.includes(id(row.ability)))return null;
    }
   }
  }
  worlds.push(fixed);
 }
 return {...request,ledger,scenarios:worlds};
}
module.exports={normalize,reduce,menuPub,buildSample,correctForecast};
