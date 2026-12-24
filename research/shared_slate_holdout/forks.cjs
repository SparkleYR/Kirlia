'use strict';
// Descriptive, noncausal audit of the first differing joint commands from the same public state.
const fs=require('node:fs'),z=require('node:zlib'),A=require('node:assert/strict'),H=require('./match.cjs'),{publicLines,board,desc}=require('../../tools/offline_arena.cjs');
function summarize(man,rows){const groups=new Map(),examples=[],counts={};for(const r of rows){if(r.status!=='complete')continue;const key=JSON.stringify([r.c.id,r.c.seed,r.c.seat,r.c.ref]);const g=groups.get(key)||{};g[r.c.arm]=r;groups.set(key,g);}
 for(const g of groups.values()){if(!g.actor||!g.student)continue;const a=g.actor,s=g.student,f=a.c.seat;let k=0;while(k<a.steps.length&&k<s.steps.length&&H.hash(a.steps[k])===H.hash(s.steps[k]))k++;if(k===a.steps.length&&k===s.steps.length){counts.identical=(counts.identical||0)+1;continue;}
 A.ok(a.steps[k]&&s.steps[k]);A.deepEqual(a.steps[k].phase,s.steps[k].phase);
 const me=a.steps[k].cmds[f]!==s.steps[k].cmds[f],opp=a.steps[k].cmds[1-f]!==s.steps[k].cmds[1-f];
 const d=a.decisions.find(d=>d.rev===k&&d.focal),e=s.decisions.find(d=>d.rev===k&&d.focal);
 const attribution=!me?'opponent-only':opp?'both':d&&e&&d.actor===e.actor&&e.cmd!==e.actor?'public-student-only':'anchor/runtime-or-other';counts[attribution]=(counts[attribution]||0)+1;
 if(attribution!=='public-student-only')continue;
 const {b}=H.make(s.c,man);try{
 for(let j=0;j<k;j++)for(let i=0;i<2;i++)if(s.steps[j].phase[i])A.ok(b.choose(b.sides[i].id,s.steps[j].cmds[i]));
 const pub=board(publicLines(b)),pretty=cmd=>cmd.split(', ').map((p,i)=>({user:b.sides[f].active[i]?.species.name??null,command:desc(b,f,i,p,pub)}));
 examples.push({roster:s.c.id,ref:s.c.ref,seed:s.c.seed,seat:f,public_turn:b.turn,active:pub.active,base:pretty(d.cmd),experimental:pretty(e.cmd),baseline_winner:a.terminal.winner,experimental_winner:s.terminal.winner});
 }finally{b.destroy();}}
 return {note:'Observed matched-game first divergence, not isolated-turn causal interventions; later choices may differ too.',first_fork_counts:counts,student_first_forks:examples};
}
if(require.main===module){const [m,p]=process.argv.slice(2);console.log(JSON.stringify(summarize(JSON.parse(fs.readFileSync(m)),JSON.parse(z.gunzipSync(fs.readFileSync(p)))),null,2));}module.exports={summarize};
