'use strict';
// Independent diagnostic, outside every decision deadline. Fix the *same*
// baseline action across reply lists, enumerate all usable joint responses in
// the same constructed position, with the same held one-turn RNG per cell.
const {cases}=require('./priority_v3_trial.cjs'),{portfolio}=require('./priority_v3_policy.cjs');
const {position}=require('./endgame_guidance_fixtures.cjs'),{make}=require('./endgame_guidance.cjs');
const {owner,sim}=require('./strategy_eval.cjs'),{usable,replies}=require('./practice_reply_search.cjs');
const fs=require('node:fs');
function run(file){
 const data=JSON.parse(fs.readFileSync(file));
 if(data.rows.length!==cases.length||data.rows.some((r,i)=>r.id!==cases[i].id))throw Error('Wrong sealed trial rows');
 const rows=[];
 for(const [i,f] of cases.entries()){
  const command=data.rows[i].d.lean.choice,b=make(f,1),{scenario}=position(owner,f,1);
  try{
   const legal=usable(b,1,scenario),old=replies(b,legal,true),newer=portfolio(b,scenario);
   for(const seed of [47111,47119]){
    const vals=new Map();
    for(const c of legal){
     b.prng=new sim.PRNG([113,seed,307,1009]);const n=owner.advanceBattle(b,[command,c]);
     try{const p=n.p1.pokemon;vals.set(c,[p.filter(x=>x.fainted).length,-p.reduce((s,m)=>s+m.hp/m.maxhp,0)]);}finally{n.destroy();}
    }
    const cmp=(x,y)=>x[0]-y[0]||x[1]-y[1],worst=xs=>xs.map(c=>vals.get(c)).reduce((x,y)=>cmp(x,y)>0?x:y),target=worst(legal);
    const result={id:f.id,seed,eligible:legal.length,worst:target};
    for(const [k,rs] of [['lean',old],['verify',newer]]){
     const w=worst(rs);result[k]={kept:rs.length,worst:w,exact:cmp(w,target)===0,ko:w[0]===target[0]};
    }
    rows.push(result);
   }
  }finally{b.destroy();}
 }
 return rows;
}
module.exports={run};if(require.main===module)console.log(JSON.stringify(run(process.argv[2]),null,2));
