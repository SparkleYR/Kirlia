'use strict';
// Offline endgame counterfactuals. All legal commands on both sides are
// enumerated at the root. Later decisions use a separate fixed heuristic;
// this is an empirical continuation oracle, not minimax over the game tree.
// These fixtures are deliberately reduced-move, synthetic, perfect-information
// endgames. They are not held-out real match outcomes. The audited planner
// is the baseline depth-1 search-only arm (no actor weighting), and the
// rollout policy is fixed for both seats. Root cases include legal but
// unproductive choices such as attacks into allies.
const assert=require('node:assert/strict');
const {Simulator}=require('../src/python/kirlia/simulator/bridge.cjs');
const {createPosition,analyzeLive}=require('../src/python/kirlia/simulator/live-model.cjs');
const {performance}=require('node:perf_hooks');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const liveModelFile=require.resolve('../src/python/kirlia/simulator/live-model.cjs');
const liveModelSha256=createHash('sha256').update(readFileSync(liveModelFile)).digest('hex');

const md='gen9championsvgc2026regmd';
const mon=(species,moves,ability,evs={},nature='Serious')=>({species,moves,ability,evs,nature});
const fixtures=[
 {id:'tempo-trickroom',scenario:{
   own:[mon('garchomp',['dragonclaw','protect','swordsdance'],'roughskin',{atk:32,spe:32,hp:2},'Jolly'),
        mon('heatran',['earthpower','protect'],'flashfire',{spa:32,hp:32,spd:2},'Modest')],
   opponent:[mon('farigiraf',['psychic','trickroom'],'armortail',{hp:32,spa:32,def:2},'Quiet'),
             mon('torkoal',['heatwave','protect'],'drought',{hp:32,spa:32,spd:2},'Quiet')]},
  ledger:{turn:5,pokemon:{own:{garchomp:{hp:.48},heatran:{hp:.36}},
    opponent:{farigiraf:{hp:.39},torkoal:{hp:.63}}},field:{weather:{id:'sunnyday',remaining:[2,2]}}}},
 {id:'guard-switch-rain',scenario:{
   own:[mon('arcanine',['flareblitz','protect'],'intimidate',{atk:32,spe:32,hp:2},'Jolly'),
        mon('venusaur',['sludgebomb','gigadrain','protect'],'chlorophyll',{spa:32,spe:32,hp:2},'Modest')],
   opponent:[mon('pelipper',['hurricane','protect'],'drizzle',{spa:32,hp:32,spd:2},'Modest'),
             mon('gyarados',['waterfall','protect'],'intimidate',{atk:32,spe:32,hp:2},'Adamant')],
   bench:{own:[],opponent:[mon('rillaboom',['grassyglide','woodhammer'],'grassysurge',{atk:32,hp:32,spd:2},'Adamant')]}},
  ledger:{turn:6,pokemon:{own:{arcanine:{hp:.30},venusaur:{hp:.44}},
    opponent:{pelipper:{hp:.38},gyarados:{hp:.52},rillaboom:{hp:.42}}},field:{weather:{id:'raindance',remaining:[1,1]}}}},
 {id:'redirection-last-wind',scenario:{
    own:[mon('garchomp',['dragonclaw','rockslide','protect'],'roughskin',{atk:32,spe:32,hp:2},'Jolly'),
         mon('sylveon',['hypervoice','protect'],'pixilate',{spa:32,hp:32,def:2},'Modest')],
    opponent:[mon('sinistcha',['ragepowder','matchagotcha'],'hospitality',{hp:32,def:32,spd:2},'Relaxed'),
              mon('dragonite',['dragonclaw','protect'],'innerfocus',{atk:32,spe:32,hp:2},'Adamant')]},
   ledger:{turn:6,pokemon:{own:{garchomp:{hp:.42},sylveon:{hp:.43}},
      opponent:{sinistcha:{hp:.35},dragonite:{hp:.43}}},
      sides:{own:{tailwind:{id:'tailwind',remaining:[1,1]}}}}}
].map(f=>({...f,scenario:{...f.scenario,allow_mega:{own:false,opponent:false},known_four:{own:true,opponent:true}}}));

const ALIVE=m=>m&&!m.fainted&&m.hp>0;
function optionsScore(b, side, choice) {
  // Independent (from live-model) deterministic approximation; actual
  // outcomes use Showdown. It intentionally has no trained weights or
  // positional value function.
  let score=0;
  for(const [i,text] of choice.split(', ').entries()){
    const slot=side.active[i], tok=text.split(' '), foe=side.foe.active.filter(ALIVE);
    if(tok[0]==='pass')continue;
    if(tok[0]==='switch'){
      const reserve=side.pokemon[Number(tok[1])-1];
      score+=side.requestState==='switch'? reserve.hp/reserve.maxhp : -1;
      continue;
    }
    if(tok[0]!=='move')continue;
    const move=b.dex.moves.get(slot.moveSlots[Number(tok[1])-1].id);
    if(move.category==='Status'){
      // Status moves can be explored at the exhaustive root; the fixed
      // continuation policy prefers direct damage, not repeating setup.
      score-=slot.volatiles.stall?.counter ? 2 : .5;
      continue;
    }
    const loc=Number(tok[2]||0);
    if(loc<0){score-=5;continue;}
    const targets=loc? [side.foe.active[loc-1]].filter(ALIVE):foe;
    if(!targets.length){score-=1;continue;}
    let type=move.type;
    let power=move.basePower||50;
    if(type==='Normal'&&slot.hasAbility(['pixilate','aerilate','refrigerate'])){
      type={pixilate:'Fairy',aerilate:'Flying',refrigerate:'Ice'}[slot.ability];power*=1.2;
    }
    const physical=move.category==='Physical';
    for(const target of targets){
      const hit=b.dex.getImmunity(type,target) && !(type==='Fire'&&target.hasAbility('flashfire')) &&
        !(type==='Ground'&&target.hasAbility('levitate')) && !(type==='Water'&&target.hasAbility(['waterabsorb','stormdrain']));
      if(!hit){score-=.3;continue;}
      const damage=(2+.44*power*slot.getStat(physical?'atk':'spa',false,true)/target.getStat(physical?'def':'spd',false,true))*
        (slot.hasType(type)?1.5:1)*2**b.dex.getEffectiveness(type,target)*(targets.length>1?.75:1);
      const accuracy=typeof move.accuracy==='number'?move.accuracy/100:1;
      score+=accuracy*(Math.min(damage,target.hp)/target.maxhp + (damage>=target.hp?.5:0));
    }
    score+=Math.max(0,move.priority||0)*.08;
  }
  return score;
}
function choose(owner,b,side){
  if(!side.requestState)return null;
  // Probe the already disposable trajectory, not a real session. This
  // saves building a separate JSON Battle clone at every continuation.
  const req=side.activeRequest;
  const bench=side.pokemon.flatMap((m,i)=>ALIVE(m)&&!m.isActive?['switch '+(i+1)]:[]);
  const slots=side.active.map((m,i)=>{
    if(req.forceSwitch)return req.forceSwitch[i]?[...bench,'pass']:['pass'];
    if(!ALIVE(m)||m.volatiles.commanding)return ['pass'];
    const a=req.active[i], choices=[];
    if(!a.trapped)choices.push(...bench);
    for(const [j,move] of a.moves.entries()){
      if(move.disabled||move.pp===0)continue;
      const target=b.actions.targetTypeChoices(move.target);
      const locs=target?[-2,-1,1,2].filter(loc=>b.validTargetLoc(loc,m,move.target)): [0];
      for(const loc of locs)choices.push('move '+(j+1)+(loc?' '+loc:''));
    }
    return choices;
  });
  const candidates=slots[0].flatMap(x=>slots[1].map(y=>x+', '+y));
  const ranked=candidates.map(c=>({c,score:optionsScore(b,side,c)})).sort((a,b)=>b.score-a.score);
  for(const {c} of ranked){
    side.clearChoice();
    const ok=side.choose(c)&&side.isChoiceDone();
    side.clearChoice();
    if(ok)return c;
  }
  return 'default';
}
function play(b,commands){
  const pending=b.sides.map(s=>Boolean(s.requestState));
  for(let side=0;side<2;side++)if(pending[side]){
    if(!b.choose(b.sides[side].id,commands[side]))throw Error('Illegal command '+commands[side]);
  }
}
function outcome(owner,root,row,col,seed,turnCap){
  const b=owner.clone(root);
  try{
    b.prng=new owner.sim.PRNG(seed);
    play(b,[row,col]);
    for(let i=0;i<turnCap&&!b.ended;i++)play(b,b.sides.map(s=>choose(owner,b,s)));
    // Never treat a censored trajectory as a victory or scored material.
    const score=b.ended?(b.winner===b.p1.name?1:b.winner===b.p2.name?0:.5):null;
    return score;
  }finally{b.destroy();}
}
const category=(b,side,choice)=>{
  const flags=new Set();
  for(const [i,text] of choice.split(', ').entries()){
    const [kind,index]=text.split(' ');
    if(kind==='switch'){flags.add('switch');continue;}
    if(kind!=='move')continue;
    const id=b.sides[side].active[i].moveSlots[Number(index)-1].id;
    const move=b.dex.moves.get(id);
    if(['protect','detect','wideguard','quickguard','spikyshield','kingsshield'].includes(id))flags.add('guard');
    if(['tailwind','trickroom','icywind','electroweb','thunderwave'].includes(id))flags.add('speed-control');
    if(['followme','ragepowder'].includes(id))flags.add('redirection');
    if(['swordsdance','nastyplot','calmmind','bulkup','dragondance'].includes(id))flags.add('setup');
    if(move.category!=='Status')flags.add('attack');
  }
  return [...flags].sort();
};
function rates(values){
  const decided=values.filter(v=>v!==null);
  const sum=decided.reduce((a,v)=>a+v,0);
  return {n:values.length,censored:values.length-decided.length,
    wins:decided.filter(x=>x===1).length,losses:decided.filter(x=>x===0).length,draws:decided.filter(x=>x===.5).length,
    lower:sum/values.length,upper:(sum+values.length-decided.length)/values.length};
}
// Conservative robust utility: uniform coverage of opponent commands
// plus worst-response result, equally weighted. Not a calibrated win rate.
function utility(byReply){
  const replies=Object.values(byReply).map(rates);
  return {lower:(replies.reduce((a,r)=>a+r.lower,0)/replies.length+Math.min(...replies.map(r=>r.lower)))/2,
    upper:(replies.reduce((a,r)=>a+r.upper,0)/replies.length+Math.min(...replies.map(r=>r.upper)))/2};
}
function audit(owner,f,sampleCount=2,turnCap=12){
 const root=createPosition(owner,f.scenario,f.ledger);
 try{
   const legal=[0,1].map(i=>owner.legal(root,i));
   assert.ok(legal[0].length*legal[1].length<=700,'Fixture not tractable');
   const planner=analyzeLive(owner,{scenarios:[f.scenario],ledger:f.ledger,depth:1});
   assert.ok(planner.recommendations.length,'No planner recommendations');
   const screened=[new Set([...planner.recommendations,...planner.search.candidate_evidence].map(r=>r.choice)),
                   new Set(planner.scenarios[0].responses.map(r=>r.choice))];
   assert.ok(screened.every((s,i)=>[...s].every(x=>legal[i].includes(x))));
   assert.equal(screened[0].size,planner.scenarios[0].screened_joint[0],'Incomplete own shortlist evidence');
   const rows=[],seeds=Array.from({length:sampleCount},(_,i)=>[8711,113+i,4225+i*7,1984]);
   const start=performance.now();
   for(const row of legal[0]){
     const replies={};
     for(const reply of legal[1])replies[reply]=seeds.map(seed=>outcome(owner,root,row,reply,seed,turnCap));
     rows.push({row,category:category(root,0,row),shortlisted:screened[0].has(row),
       oracle:utility(replies),outcomes:replies});
   }
   const bestLower=Math.max(...rows.map(r=>r.oracle.lower)),bestUpper=Math.max(...rows.map(r=>r.oracle.upper));
   const challenger=rows.filter(r=>r.oracle.upper>=bestLower);
   const screenedBest=rows.filter(r=>r.shortlisted);
   const pruned=challenger.filter(r=>!r.shortlisted);
   const top=rows.find(r=>r.row===planner.recommendations[0].choice);
   const omitted=legal[1].filter(x=>!screened[1].has(x)).map(reply=>({reply,category:category(root,1,reply),againstTop:rates(top.outcomes[reply])}));
   return {position:f.id,liveModelSha256,fixtureHash:createHash('sha256').update(JSON.stringify(f)).digest('hex'),
    seeds,turnCap,legal:legal.map(x=>x.length),screened:screened.map(x=>x.size),elapsedMs:performance.now()-start,
    simulatedTrajectories:legal[0].length*legal[1].length*sampleCount,
    censored:rows.flatMap(r=>Object.values(r.outcomes).flat()).filter(x=>x===null).length,
    bestOracle:{lower:bestLower,upper:bestUpper},bestScreened:{lower:Math.max(...screenedBest.map(r=>r.oracle.lower)),upper:Math.max(...screenedBest.map(r=>r.oracle.upper))},
    possiblyOptimal:challenger.length,possiblyOptimalPruned:pruned.length,
    prunedStrictlyBetterThanEveryScreened:pruned.filter(r=>r.oracle.lower>Math.max(...screenedBest.map(s=>s.oracle.upper))).length,
    topRecommendation:{choice:top.row,utility:top.oracle},
    prunedPotential:[...pruned].sort((a,b)=>b.oracle.lower-a.oracle.lower).map(({row,category,oracle})=>({row,category,oracle})),
    omittedReplies:omitted,rows};
 }finally{root.destroy();}
}
if(require.main===module){
 const owner=new Simulator('out/engine/md/upstream',md);
 const requested=process.argv.slice(2);
 const chosen=fixtures.filter(f=>!requested.length||requested.includes(f.id));
 assert.ok(chosen.length,'Unknown fixture');
 for(const f of chosen)console.log(JSON.stringify(audit(owner,f)));
}
module.exports={fixtures,audit,rates,utility};
