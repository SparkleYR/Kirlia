'use strict';
// Offline scoring pass; imports no hidden world into the search controller and never retimes a decision.
const fs=require('node:fs'),path=require('node:path'),{gunzipSync}=require('node:zlib'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{spawnSync}=require('node:child_process');
if(!process.argv[2]){for(const label of ['event','synthetic']){const r=spawnSync(process.execPath,[__filename,label],{stdio:'inherit',env:{...process.env,KIRLIA_REPLACEMENT_SYNTHETIC:label==='synthetic'?'1':'0'}});if(r.status!==0)process.exit(r.status||1);}}
else{
 const T=require('./trial.cjs'),{step}=require('../../tools/strategy_eval.cjs'),{publicLines}=require('../../tools/offline_arena.cjs'),label=process.argv[2],p=JSON.parse(gunzipSync(fs.readFileSync(path.join(__dirname,label+'-first.json.gz')))),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 let boards=0,scored=0;
 for(const g of p.games){assert(!g.failed);T.verify(g);const b=T.native(g.c),f=new Map(g.records.map(r=>[r.phaseIndex,r]));try{for(const [t,cmds] of g.steps.entries()){const r=f.get(t);
 if(r){assert.equal(hash(publicLines(b)),r.publicPrefixSha);assert.deepEqual(T.menu(b,g.c.seat),r.legal);for(const z of r.cells){const s=[33619,44351,57179,62581].map((seed,i)=>T.continuation(b,g.c.seat,z.cmd,seed,i%2?'defensive':'aggressive'));assert.deepEqual(s,z.scores);scored+=s.length;}boards++;}step(b,cmds);}
 }finally{b.destroy();}}
 console.log(label,p.games.length,'native full games;',boards,'verified prefixes;',scored,'matching complete alternative-outcome cells');
}
