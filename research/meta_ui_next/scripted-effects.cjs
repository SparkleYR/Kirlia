'use strict';
// Basic sparring fallback. Exact visible own request limits candidates. Opponent
// effectiveness uses only the species and source-proved current typing in the
// declassified prefix. Never reads an actual opposing mon/item/ability.
const A=require('../../tools/offline_arena.cjs');
const alive=p=>p&&!/^0(?:\/| |$)/.test(p.hp);
function frac(p){const m=/^(\d+)\/(\d+)/.exec(p?.hp||'');return m?Math.min(1,m[1]/m[2]):1;}
function ruleTyped(b,i,legal,pub,proof){
 const tmap=new Map(proof.type.map(t=>[t.slot,t.type]));
 const typeOf=f=>tmap.has(f.slot)?[tmap.get(f.slot)]:null;
 const s=b.sides[i],active=Object.fromEntries(Object.entries(pub.active).map(([slot,p])=>[slot,{...p,slot}])),foe=b.sides[1-i].id;
 const edge=(type,species,types)=>{const sp=types||b.dex.species.get(species);return (types||sp.exists)&&b.dex.getImmunity(type,sp)?2**b.dex.getEffectiveness(type,sp):0;};
 const vals=new Map();
 function scorePart(part,slot){
  const key=slot+' '+part;if(vals.has(key))return vals.get(key);
  const [kind,n,...opts]=part.split(' ');let v=0;
  if(kind==='pass')v=-100;
  else if(kind==='switch'){
   const mon=s.pokemon[+n-1];v=(s.requestState==='switch'?2:-1)+mon.hp/mon.maxhp*.25;
   for(const f of ['a','b'].map(k=>active[foe+k]).filter(alive)){
    const off=typeOf(f)||b.dex.species.get(f.species).types||[];
    v-=.18*Math.max(0,...off.map(t=>edge(t,mon.species.id)));
   }
  }else{
   const m=b.dex.moves.get(s.activeRequest.active[slot].moves[+n-1].id),me=s.active[slot];
   const loc=Number(opts.find(z=>/^-?[12]$/.test(z))||0),targets=(loc>0?[active[foe+'ab'[loc-1]]]:['a','b'].map(k=>active[foe+k])).filter(alive);
   if(m.category==='Status')v=m.heal&&me.hp<me.maxhp*.4?.95:.03;
   else if(loc<0||!targets.length)v=-3;
   else{
    const spread=['allAdjacent','allAdjacentFoes'].includes(m.target);
    const hits=targets.map(f=>(m.basePower||55)/100*(me.hasType(m.type)?1.5:1)*edge(m.type,f.species,typeOf(f))*(m.accuracy===true?1:(m.accuracy||100)/100));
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

function choose(b,i,legal,pub,proof){
 if(!proof||proof.issues?.length||!proof.type.some(t=>t.side==='opponent'))return A.ruleCmd(b,i,legal,pub);
 return ruleTyped(b,i,legal,pub,proof);
}
module.exports={choose};
