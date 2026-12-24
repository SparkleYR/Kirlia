'use strict';
// Pure standalone M-D spectator-prefix support. No Battle, side request, model,
// held item, native RNG, opponent team sheet, or I/O is accepted or inspected.
const id=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const choose=(xs,n)=>n===0?[[]]:n<0||n>xs.length?[]:xs.flatMap((v,i)=>choose(xs.slice(i+1),n-1).map(z=>[v,...z]));
const empty=reason=>({status:'unknown',reason,preview:[],confirmed:[],missing:null,possible:[],possibilities:null});
function exact(dex,value){
 if(typeof value!=='string'||!value.trim()||/[?*|]/.test(value))return null;
 const raw=value.split(',')[0].trim(),s=dex.species.get(raw);
 return s?.exists&&id(raw)===s.id&&!s.isNonstandard?s:null;
}
const family=s=>id(s.baseSpecies);
const transition=(reg,form)=>{
 if(reg.id===form.id)return true;
 if(family(reg)!==family(form)||(!form.isMega&&!form.battleOnly))return false;
 const origins=Array.isArray(form.battleOnly)?form.battleOnly:[form.battleOnly];
 // In particular, Mega Tatsugiri-Droopy belongs to the registered Droopy
 // forme, not generic/base or Stretchy; Rotom appliances are distinct.
 return origins.some(x=>id(x)===reg.id);
};
function reserveSupport({dex,publicLines,seat}={}){
 if(![0,1].includes(seat)||typeof dex?.species?.get!=='function'||!Array.isArray(publicLines)||publicLines.some(x=>typeof x!=='string'||!x.startsWith('|')||/^\|(?:split|request|choice)\|/.test(x)))return empty('complete public spectator prefix required');
 const foe='p'+(2-seat),preview=[],slots={},brought=new Map();
 let previewSeen=false,started=false,closed=false;
 const records=()=>new Map(preview.map(s=>[family(s),s]));
 const name=who=>typeof who==='string'&&who.startsWith(foe)?/^p[12]([ab]): (.+)$/.exec(who):null;
 const out=(why)=>empty(why);
 for(const line of publicLines){
  const [,tag,who,what]=line.split('|');
  if(tag==='clearpoke'){
   if(started||brought.size||closed)return out('unexpected preview reset');
   preview.length=0;previewSeen=false;continue;
  }
  if(tag==='poke'&&who===foe){
   if(started||previewSeen||closed)return out('ambiguous preview sequence');
   const s=exact(dex,what);if(!s||s.isMega||s.battleOnly)return out('unknown or nonregistered preview form');
   if(preview.some(v=>family(v)===family(s)))return out('duplicate species family in preview');
   preview.push(s);continue;
  }
  if(tag==='teampreview'){
   if(who!=='4'||preview.length!==6||previewSeen||started)return out('complete legal six and bring-four preview required');
   previewSeen=true;continue;
  }
  if(tag==='teamsize'&&who===foe&&what!=='4')return out('opposing roster size does not match M-D bring four');
  if(tag==='start'){if(!previewSeen)return out('battle prefix starts before complete preview');started=true;continue;}
  if(tag==='win'||tag==='tie'){closed=true;continue;}
  if(!who||!who.startsWith(foe))continue;
  // Unknown identities never get guessed from the nickname/display name.
  // Inputs are native declassified protocol details, not OCR.
  if(!['switch','drag','replace','detailschange','-formechange','swap','faint','-transform'].includes(tag))continue;
  const raw=name(who);if(!raw)return out('ambiguous slot or nickname evidence');const [,slot]=raw;
  if(!previewSeen||!started)return out('appearance precedes validated preview');
  if(closed)return out('unexpected appearance after terminal event');
  if(tag==='replace')return out('Illusion/identity replacement makes appearance history uncertain');
  if(['switch','drag'].includes(tag)){
   // If Illusion can be present, a perfectly readable displayed species
   // does not prove biological identity. Do not silently count it.
   if(preview.some(s=>Object.values(s.abilities||{}).some(v=>id(v)==='illusion')))return out('possible Illusion prevents certain brought identity');
   const seen=exact(dex,what),reg=seen&&records().get(family(seen));
   if(!reg||!transition(reg,seen))return out('appearance not matched to its registered preview form');
   const sibling=slots[slot==='a'?'b':'a'];
   if(sibling?.alive&&sibling.reg.id===reg.id)return out('duplicate simultaneous species family');
   if(sibling?.alive&&sibling.label===raw[2])return out('ambiguous duplicate active nickname');
   const previous=brought.get(reg.id);
   if(!previous&&(seen.isMega||seen.battleOnly))return out('battle-only form has no earlier confirmed identity');
   slots[slot]={reg,species:seen,label:raw[2],alive:true,transformed:false};
   if(!previous)brought.set(reg.id,reg);
   if(brought.size>4)return out('more than four distinct apparent brought families');
  }else{
   const r=slots[slot];if(!r)return out('slot event has no confirmed appearance');
   if(r.label!==raw[2])return out('ambiguous slot/name correspondence');
   if(tag==='faint'){r.alive=false;continue;} // never remove from brought!
   if(tag==='-transform'){r.transformed=true;continue;} // copy is not identity
   if(tag==='swap'){
    if(!/^[01]$/.test(what))return out('ambiguous position swap');
    const dest=what==='0'?'a':'b';[slots[slot],slots[dest]]=[slots[dest],slots[slot]];continue;
   }
   if(r.transformed)continue;
   const seen=exact(dex,what);
   if(!seen||!transition(r.reg,seen))return out('unverified public form transition');
   r.species=seen;
  }
 }
 if(!previewSeen)return out('missing complete bring-four preview');
 const previewIds=preview.map(s=>s.id),confirmed=previewIds.filter(x=>brought.has(x)),missing=4-confirmed.length;
 const possible=choose(previewIds.filter(x=>!brought.has(x)),missing);
 if(!possible.length)return out('no legal brought-four completion');
 return {status:missing===0?'complete':'possible',reason:null,preview:previewIds,confirmed,missing,possible,possibilities:possible.length};
}
function compactText(result){
 if(result.status==='unknown')return 'Opponent backline unknown: '+result.reason+'.';
 if(!result.missing)return 'All four brought species are identified (including any that fainted).';
 const count=result.missing,kind=count===1?'species':count===2?'pairs':'groups of '+count;
 return count+' unrevealed brought '+(count===1?'species':'members')+': '+result.possibilities+' mechanically possible '+kind+'. No bring probabilities inferred.';
}
module.exports={reserveSupport,compactText};
