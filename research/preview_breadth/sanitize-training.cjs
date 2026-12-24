'use strict';
// Source fields only, from already filtered early registration rows. The
// aggregated set record counts/events and global catalog reference ordinals
// may depend on the future and must not influence even a hash tiebreak.
const fs=require('node:fs'),path=require('node:path'),{sha}=require('../preview_plan_race/common.cjs');
const keys=['species','formOnMega','item','nature','ability','moves','sp'];
function clean(input){return {cutoff:input.cutoff,teams:input.teams.map(r=>({event:r.event,sets:r.sets.map(s=>Object.fromEntries(keys.map(k=>[k,s[k]??null])))}))};}
function materialize(){const p=path.join(__dirname,'../../out'),x=JSON.parse(fs.readFileSync(path.join(p,'preview-training.json'))),b=JSON.stringify(clean(x));fs.writeFileSync(path.join(p,'preview-training-clean.json'),b,{flag:'wx'});console.log(sha(b));}
if(require.main===module)materialize();module.exports={clean,keys};
