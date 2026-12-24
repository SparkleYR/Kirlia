'use strict';
// Public information interface shared by training and inference. Never passes an opponent object,
// oracle score/label, reveal-after-turn, future RNG or inferred private sample to a nominator.
const {N,encodeContext}=require('../distillation_v2/encoder.cjs');
const prior=require('../distillation_v2/checkpoints/student.json');
if(prior.names.join('|')!==N.join('|'))throw Error('Frozen public nominator schema mismatch');
const ix=Object.fromEntries(N.map((k,i)=>[k,i])),sum=(x,w)=>Object.entries(w).reduce((s,[k,v])=>s+v*x[ix[k]],0);
const risk={empty_target:-2,immunity_waste:-2,fakeout_waste:-2,ally_damage:-3,guard_repeat:-.8,weak_slow_attack:-.45,focus_overkill:-.45,recoil_hp_cost:-.25};
const press={first_finish:1.25,priority_finish:.9,first_damage:.65,target_finish:.4,hit_damage:.35,coordinated_finish:.18,spread_damage:.10,mega:.06,anchor_slots:.025,...risk};
const sustain={weak_guard:.8,weak_switch:.6,guard_attack:.75,first_finish:.6,guard_risk:.35,switch_pressure_gain:.35,guard_repeat:-1.25,protect_ally_pressure:-.12,double_guard:-.45,last_piece_guard:-.18};
const tempo={speed_control:.8,team_support:.5,redirection:.6,setup_cover:.55,fakeout_support:.65,setup:.4,first_damage:.35,speed_when_behind:.15,...risk};
function slateFromEncoded(e,anchor){
 const ai=e.commands.indexOf(anchor);if(ai<0||!e.keys||!e.commands.length||!e.x||e.names.join('|')!==N.join('|')||new Set(e.keys).size!==e.commands.length)throw Error('Invalid public encoded slate');
 const rows=e.commands.map((c,j)=>({c,j,x:e.x[j],key:e.keys[j]})),ret=[],sources=[];
 function add(r,why){if(r&&!ret.includes(r)&&ret.length<6){ret.push(r);sources.push(why);}}
 const highest=(f,elig=()=>true)=>rows.filter(r=>!ret.includes(r)&&elig(r.x)).map(r=>[r,f(r.x)]).sort((a,b)=>b[1]-a[1]||(a[0].key<b[0].key?-1:1))[0]?.[0];
 add(rows[ai],'frozen-public-actor');
 // Query the exact top predicted non-anchor from the previous public student even when its gate abstains.
 add(highest(x=>x.reduce((s,v,j)=>s+v*prior.weights[j],0)),'v1-disagreement-query');
 add(highest(x=>sum(x,press),x=>x[ix.attack]>0),'direct-pressure-priority');
 add(highest(x=>sum(x,risk)+sum(x,sustain),x=>x[ix.guard]+x[ix.heal]+x[ix.redirection]>0),'defensive-preservation');
 add(highest(x=>sum(x,tempo),x=>x[ix.speed_control]+x[ix.team_support]+x[ix.setup]+x[ix.fakeout_support]>0),'tempo-disruption');
 add(highest(x=>sum(x,press)*.45+sum(x,{switch_health:.3,weak_switch:.6,switch_pressure_gain:1.15,double_switch:-.6}),x=>x[ix.switch]>0),'defensive-switch');
 while(ret.length<Math.min(rows.length,6))add(highest(x=>sum(x,press)),'remaining-pressure');
 return {commands:ret.map(r=>r.c),keys:ret.map(r=>r.key),sources};
}
function publicSlate(dex,ctx,legal,anchor){return slateFromEncoded(encodeContext(dex,ctx,legal,anchor),anchor);}
module.exports={publicSlate,slateFromEncoded};
