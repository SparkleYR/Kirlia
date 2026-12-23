'use strict';
// Counterfactuals are synthetic scenarios, not footage or claims of optimal play.
// Evaluate after selection using SEPARATE random seeds, native outcomes and an
// alternative continuation (frozen actor on both complete synthetic sides).
const {owner,sim,step}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs');
const {createPosition}=require('../../tools/practice_native_position.cjs');
const {snapshot,load,decide}=require('../../tools/oracle_teacher_v2.cjs');
const {command,stream,style}=require('../../src/python/kirlia/simulator/md_actions.cjs'),actor=require('../../src/python/kirlia/resources/md-manual-actor.json');
const M=(species,ability,moves,spe=false)=>({species,ability,moves,nature:spe?'Timid':'Serious',evs:{hp:2,spa:32,spe:32}});
const heat=M('heatran','flashfire',['protect','earthpower']),fros=M('froslass','cursedbody',['shadowball'],true);
const pop=M('primarina','liquidvoice',['moonblast','haze','protect','hypervoice']),mence=M('salamence','intimidate',['dracometeor','protect','tailwind']);
const dozo=M('dondozo','unaware',['orderup','wavecrash','protect']),tat=M('tatsugiri','commander',['dracometeor','muddywater']);
const boom=M('rillaboom','grassysurge',['woodhammer','grassyglide','fakeout','highhorsepower']),tyr=M('tyranitar','sandstream',['highhorsepower','rockslide','protect']);
const drago=M('regidrago','dragonsmaw',['dragonenergy','dracometeor','protect'],true),whim=M('whimsicott','prankster',['tailwind','moonblast','protect'],true);
function mk(id,own,opp,bench,ledger,anchor,alternatives){return {id,scenario:{own,opponent:opp,bench,known_four:{own:true,opponent:true},allow_mega:{own:false,opponent:false}},ledger:{turn:6,sides:{},field:{},...ledger},anchor,alternatives};}
const cases=[
 mk('solo-poison',[heat],[fros],{}, {pokemon:{own:{heatran:{hp:.005}},opponent:{froslass:{hp:.10,status:'psn'}}}},'move 2 1, pass',['move 1, pass']),
 mk('solo-poison-repeat',[heat],[fros],{},{pokemon:{own:{heatran:{hp:.005,protected_turn:5,protect_chain:1}},opponent:{froslass:{hp:.10,status:'psn'}}}},'move 2 1, pass',['move 1, pass']),
 mk('solo-no-residual',[heat],[fros],{}, {pokemon:{own:{heatran:{hp:.005,protected_turn:5,protect_chain:1}},opponent:{froslass:{hp:.10}}}},'move 1, pass',['move 2 1, pass']),
 mk('haze-under-commander',[pop,mence],[dozo,tat],{own:[boom]},{
  interactions:{opponent:{host:'dondozo',partner:'tatsugiri'}},pokemon:{own:{primarina:{hp:.6},salamence:{hp:.92}},opponent:{dondozo:{hp:.8,boosts:{atk:2,spa:2,def:2,spd:2,spe:2}}}}
 },'move 1 1, move 1 1',['move 2, move 1 1','move 3, switch 3','switch 3, move 2']),
 mk('hazer-under-threat-before-commander',[pop,mence],[boom,tyr],{own:[heat,whim],opponent:[dozo,tat]},
 {pokemon:{own:{primarina:{hp:.38},salamence:{hp:.8}},opponent:{rillaboom:{hp:.45},tyranitar:{hp:.6}}}},
 'move 4, move 1 2',['switch 3, move 1 1','move 3, move 1 1','move 3, move 3']),
 mk('speed-control-before-dragon-energy',[mence,pop],[whim,drago],{own:[heat],opponent:[boom]},
 {pokemon:{own:{salamence:{hp:.86},primarina:{hp:.75}},opponent:{regidrago:{hp:.95}}}},
 'move 1 2, move 1 2',['move 3, move 1 2','move 2, move 4','switch 3, move 1 2'])
];
function evaluate(b,i,c,seed){const x=load(snapshot(b),seed),r=[stream(seed+1700),stream(seed+2700)],styleFor=r.map(style),model=()=>({policy:actor,sample:false,changed:0,decisions:0}),models=[model(),model()];try{
 for(let n=0;n<180&&!x.ended;n++){const dyn=x.prng;let commands;try{commands=x.sides.map((s,j)=>{if(!s.requestState)return null;if(n===0&&i===j)return c;
    x.prng=new sim.PRNG([511,n%65536,((seed+997*j)*29)%65536,1777]);return command(x,s,r[j],styleFor[j],models[j]);});}finally{x.prng=dyn;}
 for(const [j,requested] of commands.map(v=>v!==null).entries())if(requested&&!x.choose(x.sides[j].id,commands[j])&&!x.choose(x.sides[j].id,'default'))throw Error('failed native command');}
 return x.ended?Number(x.winner===x.sides[i].name)+(x.winner?0:.5):null;
 }finally{x.destroy();}}
function run(k){const b=createPosition(owner,k.scenario,k.ledger);try{const legal=arenaLegal(owner,b,0);if(!legal.includes(k.anchor))throw Error('anchor missing '+k.id);const z=decide(b,0,legal,{actorChoice:k.anchor,mode:'robust',seed:241711,deadline:performance.now()+3000,maxTransitions:240,maxNativeCalls:480});
 const C=[...new Set([k.anchor,z.choice,...k.alternatives])].filter(c=>legal.includes(c));return {id:k.id,anchor:k.anchor,accepted:z.elapsed_ms<3000?z.choice:k.anchor,search:z,check:Object.fromEntries(C.map(c=>[c,Array.from({length:12},(_,i)=>evaluate(b,0,c,692741+i*73))]))};
 }finally{b.destroy();}}
if(require.main===module)for(const k of cases)console.log(JSON.stringify(run(k)));
module.exports={cases,run,evaluate};
