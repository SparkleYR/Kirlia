'use strict';
// Standalone practice only. Restore an already-active *native* effect rather
// than re-running its start hook as if a new Encore had been used this turn.
const {createPosition:base}=require('../src/python/kirlia/simulator/live-model.cjs');
function createPosition(owner,scenario,ledger,index=0){
 // The shared snapshot constructor starts volatiles anew. Skip Encore in
 // its input; once built, restore the witnessed running effect exactly.
 // The observed weather ledger calls it "snow"; the simulator implements
 // Blizzard's accuracy bypass and Ice's Defense boost under "snowscape".
 // Preserve the public duration/uncertainty and do not mutate the caller.
 let input=ledger.field?.weather?.id==='snow'
  ?{...ledger,field:{...ledger.field,weather:{...ledger.field.weather,id:'snowscape'}}}:ledger;
 for(const k of ['own','opponent'])for(const [sp,row] of Object.entries(ledger.pokemon?.[k]||{})){
  if(!row.volatiles?.encore)continue;
  if(input.pokemon===ledger.pokemon)input={...input,pokemon:{...ledger.pokemon}};
  if(input.pokemon[k]===ledger.pokemon[k])input.pokemon[k]={...input.pokemon[k]};
  const {encore,...rest}=row.volatiles;input.pokemon[k][sp]={...row,volatiles:rest};
 }
 // A witnessed switch or denial proves first-action eligibility. An
 // Illusion identity reveal is not a new entry; the old default of 1 is
 // just as unsupported as assuming zero. Don't make that semantic choice
 // in a root whose available actions would actually depend on it.
 for(const side of ['own','opponent'])for(const m of scenario[side]){
  const rec=ledger.pokemon?.[side]?.[m.species];
  if(rec?.entry_action_state==='unknown'&&m.moves.some(x=>x==='fakeout'||x==='firstimpression')){
   throw Error('Unverifiable offline first-action eligibility');
  }
 }
 const b=base(owner,scenario,input,index);
 try{
  let refresh=false,healthChanged=false;
  for(const [n,side] of b.sides.entries())for(const m of side.active){
   if(!m||m.fainted)continue;
   const rec=ledger.pokemon?.[n?'opponent':'own']?.[m.species.id];
   if(!rec)continue;
   // The public 1/100 bucket can represent multiple integer HP totals.
   // A witnessed Sash proc removes that uncertainty for this active stint.
   if(rec.one_hp_from_sash&&m.hp!==1){m.hp=1;healthChanged=true;}
   if(m.volatiles.stall&&rec.protected_turn===ledger.turn-1&&rec.protect_chain>0){
    // The successful turn's residual already consumed one of the two ticks.
    m.volatiles.stall.duration=1;
   }
   const lock=rec.volatiles?.encore;
   if(!lock)continue;
   const span=lock.remaining;
   if(!['native-own','spectator-lock'].includes(lock.source)||!m.hasMove(lock.move)||
      !Array.isArray(span)||span.length!==2||!span.every(x=>Number.isInteger(x)&&x>=1&&x<=4)||span[0]>span[1]){
    throw Error('Unverifiable offline Encore lock');
   }
   const duration=span[index%2];
   // In the pinned simulator Encore uses only target, move and remaining
   // duration after its start hook. No secret opponent team or RNG needed.
   m.volatiles.encore=b.initEffectState({id:'encore',target:m,move:lock.move,duration});
   refresh=true;
  }
  if(refresh){
   for(const m of b.getAllActive()){
    for(const v of m.moveSlots){v.disabled=false;v.disabledSource='';}
    b.runEvent('DisableMove',m);
    for(const v of m.moveSlots)b.singleEvent('DisableMove',b.dex.getActiveMove(v.id),null,m);
   }
  }
  if(refresh||healthChanged)b.makeRequest('move');
  return b;
 }catch(err){b.destroy();throw err;}
}
module.exports={createPosition};
