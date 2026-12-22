'use strict';
// Offline adapter. The caller may supply our actual four and a spectator log
// prefix. There is deliberately no opposing Side, hidden sheet, or RNG input.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const data=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'../src/python/kirlia/resources/md-field.json.gz'))));
const id=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const fieldKey={sunnyday:'weather',raindance:'weather',sandstorm:'weather',snow:'weather',snowscape:'weather',
  grassyterrain:'terrain',electricterrain:'terrain',psychicterrain:'terrain',mistyterrain:'terrain'};
function readPublic(lines,seat){
 const foe='p'+(2-seat),records={},slots={},field={},sides={own:{},opponent:{}};let turn=0,foeMega=false;
 const record=m=>(records[m]||={moves:[],hp:1,boosts:{},was_active:true,volatiles:{}});
 const monFrom=p=>slots[p?.slice(0,3)],team=p=>p?.startsWith(foe)?'opponent':'own';
 for(const line of lines){
  const [,kind,who,what,extra,...rest]=line.split('|');const opp=who?.startsWith(foe),m=monFrom(who);
  if(kind==='turn'){turn=+who;continue;}
  if(['switch','drag','replace','detailschange','-formechange'].includes(kind)&&opp){
   const species=id(what.split(',')[0]),slot=who.slice(0,3);
   if(['switch','drag'].includes(kind)){if(m){record(m).boosts={};record(m).volatiles={};}record(species).entry=turn;}
   else if(m&&species!==m){records[species]=record(m);delete records[m];}
   slots[slot]=species;record(species);
  }
  const actor=monFrom(who),r=actor&&record(actor);
  if(opp&&r){
   const condition=['switch','drag','replace'].includes(kind)?extra:['-damage','-heal','-sethp'].includes(kind)?what:null;
   if(condition){const [h,status]=condition.split(' ');const [n,d]=h.split('/').map(Number);if(d)r.hp=n/d;r.status=status==='fnt'?null:status||null;}
   if(kind==='faint'){r.hp=0;r.fainted=true;}
   if(kind==='move'&&!line.includes('|[from]')){const move=id(what);if(!r.moves.includes(move))r.moves.push(move);r.last_move=move;}
   if(kind==='-ability')r.ability=id(what);
   if(kind==='-item'||kind==='-enditem'){r.item=id(what);r.item_active=kind==='-item';}
   if(kind==='-mega'){foeMega=true;if(extra)r.item=id(extra);}
   if(kind==='-status')r.status=what;if(kind==='-curestatus')r.status=null;
   if(kind==='-boost'||kind==='-unboost'||kind==='-setboost')r.boosts[what]=Math.max(-6,Math.min(6,kind==='-setboost'?+extra:(r.boosts[what]||0)+(kind==='-boost'?1:-1)*+extra));
   if(kind==='-clearboost')r.boosts={};
   if(kind==='-start')r.volatiles[id(what.replace(/^move: /,''))]={};
   if(kind==='-end')delete r.volatiles[id(what.replace(/^move: /,''))];
  }
  if(kind==='-clearallboost')for(const mon of Object.values(records))mon.boosts={};
  if(kind==='-weather'&&what!=='[upkeep]'){if(who==='none')delete field.weather;else field.weather={id:id(who),since:turn};}
  if(kind==='-fieldstart'||kind==='-fieldend'){const f=id(who.replace(/^move: /,'')),k=fieldKey[f]||f;if(kind==='-fieldstart')field[k]={id:f,since:turn};else delete field[k];}
  if(kind==='-sidestart'||kind==='-sideend'){const k=id(what.replace(/^move: /,'')),s=sides[team(who)];if(kind==='-sidestart')s[k]={id:k,since:turn};else delete s[k];}
 }
 // Unknown duration is an interval (never read the engine's hidden next expiry).
 for(const group of [field,...Object.values(sides)])for(const e of Object.values(group)){
   if(!['tailwind','trickroom','reflect','lightscreen','auroraveil','sunnyday','raindance','sandstorm','snow',...Object.keys(fieldKey)].includes(e.id))continue;
   const low=e.id==='tailwind'?4:5,high=['tailwind','trickroom'].includes(e.id)?low:8;
   const passed=Math.max(0,turn-Math.max(1,e.since));e.remaining=[Math.max(1,low-passed),Math.max(1,high-passed)];
 }
 return {records,slots,field,sides,turn,foeMega};
}
function guess(dex,species,seen,preview){
 const sp=dex.species.get(species),base=id(sp.baseSpecies),pool=dex.species.getMovePool(species),moves=seen.moves.filter(m=>pool.has(m)).slice(-4);
 const rows=data.sheets[base]||data.sheets[species]||[];
 let best=null,top=-1;for(const [sig,partners,n] of rows){
  const compatible=(!seen.ability||seen.ability===sig[0]||sp.isMega)&&(!seen.item||seen.item===sig[1])&&moves.every(m=>sig.slice(3).includes(m));
  const score=compatible?n*data.factor**partners.filter(p=>preview.includes(p)).length:-1;
  if(score>top){best=sig;top=score;}
 }
 for(const m of [...(best?.slice(3)||[]),...Array.from(pool).sort((a,b)=>dex.moves.get(b).basePower-dex.moves.get(a).basePower||a.localeCompare(b))]){
  if(moves.length===4)break;if(pool.has(m)&&!moves.includes(m))moves.push(m);
 }
 const nature=dex.natures.get(best?.[2]||'serious'),off=sp.baseStats.atk>sp.baseStats.spa?'atk':'spa';
 return {species,moves,nature:nature.name,ability:seen.ability||(!sp.isMega&&best?.[0])||id(sp.abilities[0]),
   item:seen.item_active===false?'':seen.item||best?.[1]||'',evs:{hp:2,spe:32,[off]:32}};
}
function buildView(dex,own,preview,lines){
 const o=readPublic(lines,own.n),opponent=Object.values(o.slots).filter(m=>!o.records[m]?.fainted),seen=Object.keys(o.records);
 const active=own.active.filter(m=>m&&!m.fainted),bench=own.pokemon.filter(m=>!m.isActive&&!m.fainted);
 const encode=m=>({species:m.species.id,item:m.item,ability:m.ability,nature:m.set.nature,evs:m.set.evs,
   moves:m.moveSlots.map(x=>x.id),move_pp:Object.fromEntries(m.moveSlots.map(x=>[x.id,x.pp]))});
 const scenario={use_actor:true,own:active.map(encode),opponent:opponent.map(m=>guess(dex,m,o.records[m],preview)),
   bench:{own:bench.map(encode),opponent:seen.filter(m=>!opponent.includes(m)&&!o.records[m].fainted).map(m=>guess(dex,m,o.records[m],preview))},
   allow_mega:{own:!own.pokemon.some(m=>m.species.isMega),opponent:!o.foeMega},known_four:{own:true,opponent:seen.length>=4}};
 const ledger={turn:o.turn,field:o.field,sides:o.sides,pokemon:{opponent:o.records,own:Object.fromEntries(own.pokemon.map(m=>[m.species.id,{
   hp:m.hp/m.maxhp,status:m.status,boosts:m.boosts,fainted:m.fainted,last_move:m.lastMove?.id,active_turns:m.activeMoveActions,
   item_active:!!m.item,volatiles:Object.fromEntries(Object.keys(m.volatiles).map(k=>[k,{}]))}]))}};
 for(const r of Object.values(o.records))r.active_turns=Math.max(0,o.turn-Math.max(1,r.entry??o.turn));
 return {scenario,ledger};
}
module.exports={readPublic,buildView,guess};
