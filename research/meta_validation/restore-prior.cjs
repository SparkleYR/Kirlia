'use strict';
// Species-only identities are solely negative grouping keys, never simulated sets.
const fs=require('node:fs'),{run}=require('./purge.cjs'),split=require('./split-audit.json');
const groups=require('./identity-only.json').map(rows=>rows.map(r=>({...r,team:r.species.map(species=>({species,nature:'',ability:'',item:'',moves:[]}))})));
const out=run(process.argv[2],process.argv[3],groups);
if(out.purgedPriorSha256!==split.purgedPriorSha256)throw Error('historical prior reconstruction mismatch');
console.log(out.teams.retained,'historical teams, digest verified');
