'use strict';
// Map only through the acting side's native menu and the PUBLIC target label.
// Never dereference the other simulator Side in a product-facing mapper.
const id=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function actions(side,command,pub){
 const own=side.id,foe=own==='p1'?'p2':'p1',out=[];
 for(const [slot,token] of command.split(',').entries()){
  const [kind,number,...options]=token.trim().split(/\s+/);if(kind==='pass')continue;
  const mon=side.active[slot];if(!mon||mon.fainted)return null;
  const actor=id(mon.species.id);
  if(kind==='switch'){
   const to=side.pokemon[Number(number)-1];if(!to)return null;
   out.push({kind:'switch',slot,actor,switch_to:id(to.species.id)});continue;
  }
  if(kind!=='move')return null;
  const m=side.activeRequest.active?.[slot]?.moves?.[Number(number)-1];if(!m)return null;
  const t=options.find(x=>/^-?[12]$/.test(x)),loc=Number(t||0),ownTarget=loc<0,sideId=ownTarget?own:foe;
  const display=loc?pub.active[sideId+'ab'[Math.abs(loc)-1]]:null;
  if(loc&&(!display||/^0(?:\/| |$)/.test(display.hp||'')))return null;
  const target=loc?id(display.species):null;if(loc&&!target)return null;
  out.push({kind:'move',slot,actor,move:id(m.id),target_side:loc?(ownTarget?'ally':'foe'):null,target,mega:options.find(x=>x.startsWith('mega'))||null});
 }
 return out.length?out:null;
}
const key=a=>JSON.stringify(a.map(x=>[x.slot,x.actor,x.kind,x.move||null,x.switch_to||null,x.target_side||null,x.target||null,x.mega||null]));
function menuMap(s,legal,pub){
 const m=new Map();for(const c of legal){const a=actions(s,c,pub);if(a){const k=key(a);m.set(k,m.has(k)?null:c);}}
 return m;
}
function privateWorldBoard(b){
 const active={};for(const s of b.sides)for(const [j,m] of s.active.entries())if(m)active[s.id+'ab'[j]]={species:m.species.id,hp:m.fainted?'0 fnt':m.hp+'/'+m.maxhp};
 return {active};
}
module.exports={actions,key,menuMap,privateWorldBoard};
