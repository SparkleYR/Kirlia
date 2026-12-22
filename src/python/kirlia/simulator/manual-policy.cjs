'use strict';
// Only the manual M-D planner opts into these frozen local policies.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
let installed;

function load(owner) {
  if (owner.formatId !== 'gen9championsvgc2026regmd') throw Error('Requires M-D doubles');
  if (installed) return installed;
  const preview = require('./md_preview.cjs');
  const actor = require('./md_policy.cjs');
  const runner = require('./md_actions.cjs');
  const read = kind => fs.readFileSync(path.join(__dirname, '../resources/md-'+kind+'.json'));
  const a = read('manual-actor'), p = read('preview');
  const pair = JSON.parse(read('manual-pair'));
  const moves = actor.validate(JSON.parse(a)), picks = preview.validate(JSON.parse(p));
  // Keep the original checkpoint that trained the preview reproducible.
  // The manual continuation was trained with that exact preview frozen.
  if (picks.actor_sha256 !== hash(read('actor')) || pair.original !== picks.actor_sha256 ||
      pair.candidate !== hash(a) || pair.preview !== hash(p)) throw Error('Mismatched self-play checkpoints');
  const metadata = {ready:true,format:owner.formatId,actor_sha256:hash(a),preview_sha256:hash(p),
    preview_training_actor:pair.original};
  installed = {preview,runner,moves,picks,metadata};
  return installed;
}

function status(owner) {
  try { return load(owner).metadata; }
  catch (error) { return {ready:false,reason:error.message}; }
}

function previewPlan(owner,{own,foe,include_all=false}) {
  const {preview,picks,metadata} = load(owner);
  const dex = owner.sim.Dex.mod('champions');
  const foes = foe.map(id=>dex.species.get(id));
  if (new Set(foes.map(s=>s.id)).size!==6 || foes.some(s=>!s.exists || s.isNonstandard))
    throw Error('Need six opposing species');
  const checked = owner.team(own.map(row=>({
    species:dex.species.get(row.species).name, level:50, nature:row.nature, evs:row.evs,
    ability:dex.abilities.get(row.ability).name, item:row.item ? dex.items.get(row.item).name : '',
    moves:row.moves.map(id=>dex.moves.get(id).name),
  })));
  if (!checked.valid) throw Error(checked.problems.join(' '));
  // A preview request initializes stats and Mega availability. No invented
  // opponent sets enter the encoder, which takes species data alone.
  const battle = new owner.sim.Battle({formatid:owner.formatId,seed:[1,2,3,4],send(){},
    p1:{name:'Player',team:checked.team},p2:{name:'Placeholder',team:structuredClone(checked.team)}});
  try {
    const data = preview.encode(battle.dex,battle.p1.pokemon,foes);
    const {logits} = preview.choose(data,picks);
    const alternatives = preview.actions.map((indices,i)=>{
      const command = indices.map(j=>battle.p1.pokemon[j].species.id);
      return {command,lead:command.slice(0,2),reserve:command.slice(2),expected_score:logits[i]};
    }).sort((a,b)=>b.expected_score-a.expected_score);
    return {recommended:alternatives[0],alternatives:alternatives.slice(0,3),...(include_all?{all_plans:alternatives}:{}),score_kind:'Self-play preview · 90 lead and reserve combinations',
      policy:{kind:'preview',active:true,id:metadata.preview_sha256,candidates:logits.length}};
  } finally { battle.destroy(); }
}

function actionWeights(owner,battle,legal,ledger) {
  const {runner,moves} = load(owner);
  const weights = new Map(), side = battle.p1;
  const previous = side.pokemonLeft;
  // An unseen bench is not evidence of a two-Pokémon endgame.
  const fainted = Object.values(ledger.pokemon?.own || {}).filter(m=>m.fainted).length;
  side.pokemonLeft = Math.max(previous,4-fainted);
  try {
    const actor = {policy:moves,sample:false,legal:new Set(legal),changed:0,decisions:0,
      onScores(rows) {
        for (const {cmd,weight} of rows) {
          if (!Number.isFinite(weight)) throw Error('Invalid actor scores');
          weights.set(cmd,(weights.get(cmd)||0)+weight/8);
        }
      }};
    // Average eight reproducible training-style shortlists to avoid flicker.
    for (let i=1;i<=8;i++) {
      const r = runner.stream(i*7919);
      const style = runner.style(r);
      runner.command(battle,side,r,style,actor);
    }
    if (!weights.size) throw Error('No supported legal pair');
    return weights;
  } finally { side.pokemonLeft = previous; }
}
// A short damage search can spend the only answer to a withdrawn threat.
// Use verified reserves only. Hypothetical opponent switches do not earn value.
function preserveOptions(battle,ledger,legal,table,details) {
  const plans=new Map(), dex=battle.dex;
  const back=battle.p2.pokemon.filter(m=>!m.isActive && !m.fainted &&
    ledger.pokemon?.opponent?.[m.species.id]?.was_active);
  const hits=(m,f)=>m.moveSlots.filter(slot=>slot.pp>0).map(slot=>dex.moves.get(slot.id)).filter(move=>
    move.category!=='Status' && dex.getImmunity(move.type,f) && dex.getEffectiveness(move.type,f)>=2);
  for(const [slot,mon] of battle.p1.active.entries()){
    if(!mon||mon.fainted)continue;
    const counter=back.find(foe=>hits(mon,foe).length && !battle.p1.pokemon.some(m=>
      m!==mon && !m.fainted && hits(m,foe).length));
    const confused=!!mon.volatiles.confusion;
    if(!counter && !confused)continue;
    const danger=table.filter(d=>d.side===1 && d.target===mon.species.id && d.available && d.max>=mon.hp/mon.maxhp);
    if(!danger.length && !confused)continue;
    for(const cmd of legal) {
      const pair=details(battle,0,cmd), swap=pair.find(a=>a.slot===slot && a.kind==='switch');
      const partner=pair.find(a=>a.slot!==slot && a.move);
      if(!swap || !partner || partner.target_side==='ally')continue;
      const incoming=battle.p1.pokemon.find(m=>m.species.id===swap.switch_to);
      if(!incoming || incoming.hp/incoming.maxhp<.3)continue;
      const pressure=table.filter(d=>d.side===0 && d.actor===partner.actor && d.move===partner.move &&
        d.available && (!partner.target||d.target===partner.target));
      if(!pressure.some(d=>d.max>0))continue;
      const guards=partner.spread && battle.p2.active.some(m=>m?.hasMove('wideguard'));
      const safe=danger.filter(d=>dex.getEffectiveness(d.type,incoming)<0 || !dex.getImmunity(d.type,incoming));
      const importance=(counter ? .85 : 0)+(confused ? .45 : 0)+(safe.length ? .2 : 0);
      const damage=Math.max(...pressure.map(d=>d.min));
      // A switch costs one action. Reward the other slot for covering the
      // incoming Pokémon by removing a threat on even the low damage roll.
      // Accuracy, opposing switches, Protect and speed still matter in search.
      let cover=0;
      if(!partner.spread)for(const d of pressure){
        const target=battle.p2.active.find(t=>t && !t.fainted && t.species.id===d.target);
        if(!target || d.min<target.hp/target.maxhp)continue;
        const threatens=table.some(hit=>hit.side===1 && hit.actor===d.target && hit.available &&
          dex.getImmunity(hit.type,incoming) && dex.getEffectiveness(hit.type,incoming)>0);
        const accuracy=d.accuracy===true ? 1 : Number(d.accuracy||0)/100;
        cover=Math.max(cover,accuracy*(threatens ? .45 : .18));
      }
      const order=importance+Math.min(1,damage)+cover-(guards ? .55 : 0);
      plans.set(cmd,{order,bonus:importance+cover,cover,actor:mon.species.id,counter:counter?.species.id,confused});
    }
  }
  return plans;
}
// Roll forward the disposable search branch with the same frozen policy on
// both sides. Invalid or unfinished continuations contribute no evidence.
function finish(owner,battle,seed) {
  const {runner,moves}=load(owner);
  const agents=battle.sides.map((_,i)=>{
    const r=runner.stream(seed^(i?0x7ad3:0x3ffe));
    return {r,style:runner.style(r),actor:{policy:moves,sample:false,changed:0,decisions:0}};
  });
  const end=battle.turn+12;
  for(let n=0;!battle.ended && battle.turn<end && n<32;n++){
    const commands=battle.sides.map((side,i)=>{
      if(!side.requestState) return null;
      const {r,style,actor}=agents[i];
      return runner.command(battle,side,r,style,actor);
    });
    if(!commands.some(Boolean))return null;
    for(const [i,cmd] of commands.entries()){
      if(cmd && !battle.choose(battle.sides[i].id,cmd))return null;
    }
  }
  return !battle.ended ? null : battle.winner===battle.p1.name ? 1 : battle.winner===battle.p2.name ? -1 : 0;
}
module.exports = {status,previewPlan,actionWeights,preserveOptions,finish};
