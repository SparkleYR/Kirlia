'use strict';
// Next OFFLINE 7aa-only projection bridge. It wraps rather than edits the
// historical public reducer and shared live-model. No hidden activation guessed.
const path=require('node:path'),{execFileSync}=require('node:child_process');
const base=require('../../tools/recovery_projection.cjs');
const {createPosition:original}=require('../../tools/practice_native_position.cjs');
const PIN='7aa073fb2e466ad984fa24619312f87e42543a46',FORMAT='gen9championsvgc2026regmd';
const START='public-flash-fire-start';
const proofs=new WeakSet(),verifiedModules=new WeakSet();
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const slot=x=>/^(p[12][ab]):/.exec(String(x||''))?.[1];
function requirePin(owner){
 if(owner?.runtime?.revision!==PIN||owner?.formatId!==FORMAT||!owner?.sim?.Battle)throw Error('Next Fire Boost adapter requires exact corrected 7aa M-D owner');
 // Check the actual loaded module, not a caller's string metadata. Cached per
 // module after verification; the dedicated research loader also pins source.
 if(!verifiedModules.has(owner.sim)){
  const m=Object.values(require.cache).find(x=>x.exports===owner.sim&&/[\\/]dist[\\/]sim[\\/]index\.js$/.test(x.filename));
  if(!m)throw Error('Unverified actual next simulator module');
  const root=path.resolve(path.dirname(m.filename),'../..'),git=a=>execFileSync('git',a,{cwd:root,encoding:'utf8',windowsHide:true}).trim();
  if(git(['rev-parse','HEAD'])!==PIN)throw Error('Mixed native pin rejected by Fire Boost adapter');
  git(['diff','--quiet','HEAD','--','sim','data','lib','config/formats.ts']);
  verifiedModules.add(owner.sim);
 }
}
function normalizeFireBoost(lines,view,seat,dex){
 if(![0,1].includes(seat)||!Array.isArray(lines)||!dex||lines.some(l=>typeof l!=='string'||/^\|(split|request|choice|sideupdate|updatepoke|swap)\|/.test(l)))throw Error('Normalized public-only prefix required for Fire Boost');
 // Normalized protocol slots retain actor identity across swaps. Never carry
 // proof across an entry boundary (including two switches within one turn).
 const actors={};let turn=0;
 for(const line of lines){
  const [,kind,who,what]=line.split('|'),p=slot(who);
  if(kind==='turn'){turn=Number(who);continue;}if(!p)continue;
  if(['switch','drag','replace'].includes(kind)){
   actors[p]={species:id(what?.split(',')[0]),proof:null};continue;
  }
  if(!actors[p])continue;const a=actors[p];
  if(['detailschange','-formechange'].includes(kind)){
   const sp=dex.species.get(what?.split(',')[0]),before=dex.species.get(a.species);
   if(sp.id!==a.species&&(!sp.isMega||!before.exists||id(sp.baseSpecies)!==id(before.baseSpecies)))a.proof=null;
   a.species=sp.id;continue;
  }
  if(kind==='faint'||kind==='-transform'){a.proof=null;continue;}
  if(kind==='-start'&&id(what)==='abilityflashfire')a.proof={turn,entrySpecies:a.species};
  if(kind==='-end'&&['abilityflashfire','flashfire','fireboost'].includes(id(what)))a.proof=null;
 }
 // Remove untyped generic keys. Recreate a canonical marker only for verified
 // currently active same-entry evidence, remembering identity independently
 // of the currently visible ability. A raw cloned/forged marker is not proof.
 for(const side of ['p1','p2'])for(const r of Object.values(view.records[side]||{})){
  if(!r.volatiles)continue;delete r.volatiles.abilityflashfire;delete r.volatiles.flashfire;delete r.volatiles.fireboost;
 }
 if(view.issues?.length)return view;
 for(const [p,a] of Object.entries(actors)){
  const r=view.slots[p];if(!r||!r.active||r.fainted||r.species!==a.species||!a.proof)continue;
  const proof=Object.freeze({source:START,turn:a.proof.turn,entrySpecies:a.proof.entrySpecies,species:r.species,slot:p,relativeSide:p.slice(0,2)==='p'+(seat+1)?'own':'opponent'});
  proofs.add(proof);r.volatiles.flashfire=proof;
 }
 return view;
}
function reduce(dex,lines,seat,ownTeam){return normalizeFireBoost(lines,base.reduce(dex,lines,seat,ownTeam),seat,dex);}
function stripLedger(ledger){
 // Defensive copy; the historical builder must not add any unverified
 // legacy key even for a mon whose registered ability is Flash Fire.
 const stripped={...ledger,pokemon:{...ledger.pokemon}};
 for(const side of ['own','opponent']){
  stripped.pokemon[side]={...ledger.pokemon?.[side]};
  for(const [sp,row] of Object.entries(stripped.pokemon[side])){
   const v={...row.volatiles};delete v.flashfire;delete v.abilityflashfire;delete v.fireboost;
   stripped.pokemon[side][sp]={...row,volatiles:v};
  }
 }
 return stripped;
}
function createPosition(owner,scenario,ledger,index=0){
 requirePin(owner);
 const b=original(owner,scenario,stripLedger(ledger),index);
 try{
  if(!(b instanceof owner.sim.Battle))throw Error('Mixed snapshot runtime');
  for(const [n,side] of ['own','opponent'].entries())for(const m of b.sides[n].active){
   if(!m||m.fainted||m.hp<=0)continue;
   const proof=ledger.pokemon?.[side]?.[m.species.id]?.volatiles?.flashfire;
   if(!proof||!proofs.has(proof)||proof.source!==START||proof.species!==m.species.id||proof.relativeSide!==side)continue;
   if(!m.addVolatile('flashfire',m)||!m.volatiles.flashfire)throw Error('Verified native Fire Boost hydration failed');
  }
  return b;
 }catch(e){b.destroy();throw e;}
}
module.exports={PIN,FORMAT,normalize:base.normalize,reduce,normalizeFireBoost,createPosition,createPositionWithFireBoost:createPosition};
