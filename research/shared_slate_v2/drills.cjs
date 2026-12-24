'use strict';
// Build offline coach cards from ONLY independent-confirmed, diagnostic registration turns.
// Input boundary: public row for display; secondary per-world scores ONLY for feedback.
// Never open full episode, hidden opponent teams/items, seeds, replies, or later actual log.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{owner}=require('../../tools/strategy_eval.cjs'),{board}=require('../../tools/offline_arena.cjs');
const {state,semantics}=require('../distillation_v2/encoder.cjs');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),dex=owner.sim.Dex.mod('champions'),name=x=>dex.species.get(x).name||x,hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function asText(p,b){
 if(p.kind==='pass')return 'Slot '+p.slot+': pass';
 const who=name(p.actor?.species||'')||('slot '+p.slot);
 if(p.kind==='switch')return who+' → switch to '+name(p.replacement.species);
 let target=p.loc>0?' → foe '+('AB'[p.loc-1])+': '+(p.target?name(p.target.species):'empty slot (native retargeting applies)'):
   p.loc<0?' → ally '+('AB'[-p.loc-1])+': '+(p.target?name(p.target.species):'empty slot'):
   p.move.target==='allAdjacentFoes'?' → opposing side (spread)':p.move.target==='allAdjacent'?' → adjacent Pokémon (spread)':'';
 return who+': '+(p.mega?'Mega + ':'')+p.move.name+target;
}
function card(r,z,trainingDemo=false){
 const eligible=r&&(trainingDemo?(r.split==='train'&&r.roster_group>=0&&r.roster_group<44):(r.split==='evaluate'&&r.roster_group>=56&&r.roster_group<64));
 if(!eligible||!r.preferred||!z||!z.confirmed||!same([r.id,r.incumbent,r.preferred],[z.id,z.incumbent,z.preferred]))throw Error('Wrong split or missing independent confirmation');
 if(z.worlds.length!==2||z.worlds.some(w=>w.paired_samples!==12||w.paired_net<2))throw Error('Invalid confirmation evidence');
 const b=state(dex,r.context),pub=board(r.context.public_prefix),foe='p'+(2-r.context.seat),top=r.labels.find(x=>x.action===r.preferred);
 const factors=Object.entries(b.view.field||{}).filter(([,v])=>v&&v.id).map(([k,v])=>k+': '+v.id);
 const own=r.context.own.pokemon,slots=r.context.own.active_slots;
 const options=r.slate.map(c=>({id:hash(r.id+'\n'+c).slice(0,12),text:semantics(b,dex,c).parts.map(p=>asText(p,b)).join('  /  ')})).sort((a,b)=>a.id.localeCompare(b.id));
 if(new Set(options.map(o=>o.id)).size!==options.length)throw Error('Option ID collision');
 const select=c=>hash(r.id+'\n'+c).slice(0,12);
 return {id:r.id,turn:r.turn,source:trainingDemo?'TRAINING DEMONSTRATION: synthetic roster used to develop the student. Not held-out evidence.':'synthetic diagnostic roster; not used to fit or calibrate',own_active:slots.map((k,j)=>{const m=k==null?null:own[k];return 'AB'[j]+': '+(m&&m.alive?name(m.species)+' '+Math.round(m.hp*m.maxhp)+'/'+m.maxhp+(m.status?' '+m.status:'')+(m.commanding?' (Commander)':''):'vacant/fainted');}),
  own_bench:own.filter((m,k)=>!slots.includes(k)).map(m=>name(m.species)+' '+Math.round(m.hp*m.maxhp)+'/'+m.maxhp),
  foe_active:['a','b'].map((x,j)=>{const m=pub.active[foe+x],f=b.foe[j];return x.toUpperCase()+': '+(m?name(m.species)+' '+m.hp+(f?.commanding?' (Commander)':''):'vacant');}),
  own_resources:own.map((m,j)=>({name:name(m.species),active:slots.includes(j),hp:Math.round(m.hp*m.maxhp)+'/'+m.maxhp,ability:m.ability,item:m.item||'none',boosts:Object.entries(m.boosts||{}).filter(([,v])=>v!==0).map(([k,v])=>k+' '+v),moves:m.moves.map(v=>v.id+' ('+v.pp+'/'+v.maxpp+')')})),
  observed_foes:b.foe.filter(Boolean).map(m=>({name:name(m.species),ability:m.ability||'unrevealed',item:m.item??'unrevealed',moves:m.moves.map(x=>x.id),boosts:Object.entries(m.boosts||{}).filter(([,v])=>v!==0).map(([k,v])=>k+' '+v)})),
  observed_side_effects:Object.entries(b.view.sides||{}).flatMap(([side,e])=>Object.entries(e).filter(([,v])=>v).map(([k])=>side+': '+k)),
  public_foe_six:pub.six[foe],field:factors,options,incumbent:select(r.incumbent),confirmed:select(r.preferred),
  training_evidence:top.worlds.map(w=>({paired_samples:w.samples,net_outcome_points:w.paired_net,robust_delta:w.delta})),
  independent:z.worlds.map(w=>({paired_samples:w.paired_samples,anchor_points:w.anchor,preferred_points:w.alternative,net_outcome_points:w.paired_net})),
  public_history:r.context.public_prefix.filter(l=>!/^\|(player|teampreview|gametype|gen|tier|teamsize|rule|poke|clearpoke|start)\|/.test(l))};
}
function build(dir,trainingDemo=false){
 const rows=[];for(const f of fs.readdirSync(dir).filter(f=>/^public-\d+-\d+-\d+\.json$/.test(f))){
  const r=JSON.parse(fs.readFileSync(path.join(dir,f)));if(r.split!==(trainingDemo?'train':'evaluate')||!r.preferred)continue;
  const z=JSON.parse(fs.readFileSync(path.join(dir,'confirm-'+r.id+'.json')));if(z.confirmed)rows.push(card(r,z,trainingDemo));
 } rows.sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}));
 const used=new Set(),kept=trainingDemo?rows.filter(c=>{const group=c.id.split('-')[0];if(used.has(group)||used.size>=8)return false;used.add(group);return true;}):rows;
 return {schema:'offline-md-verified-drills-1',deck:trainingDemo?'Development examples from training, NOT independent evaluation':'Untouched synthetic diagnostic boards',warning:'Retrospective synthetic counterfactuals only. Two plausible hidden worlds and fixed reply/continuation policies do not prove a universal best move. The other proposed actions have no independent confirmation here. Ties score half a point.',cards:kept};
}
if(require.main===module){const [dir,out,flag]=process.argv.slice(2);if(flag&&flag!=='--training-demo')throw Error('unknown mode');const pack=build(dir,flag==='--training-demo');fs.writeFileSync(out,JSON.stringify(pack,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({deck:pack.deck,verified_drills:pack.cards.length}));}
module.exports={card,build};
