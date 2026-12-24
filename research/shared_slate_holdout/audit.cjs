'use strict';
// Also reproduce all invoked student readouts from the public context at that turn.
// This is separate from the independent native no-menu replay checker.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto'),A=require('node:assert/strict');
const {owner}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{publicLines}=require('../../tools/offline_arena.cjs');
const H=require('./match.cjs'),{independent}=require('./verify.cjs');
function audit(m,rows,model,diagnostic){const S=require('../shared_student_v2/student.cjs'),keys=new Set();let attempts=0,complete=0,legal=0,readouts=0,changed=0,commands=0;const grid=H.grid(m);A.equal(rows.length,grid.length);
 for(let j=0;j<rows.length;j++){const r=rows[j];A.deepEqual(r.c,grid[j]);const key=H.hash(r.c);A.ok(!keys.has(key));keys.add(key);attempts++;if(r.status!=='complete')continue;
 commands+=independent(r,m);const {b,reg}=H.make(r.c,m);let inspected=0;
 try{for(let rev=0;rev<r.steps.length;rev++){const u=r.steps[rev];A.deepEqual(u.phase,b.sides.map(s=>s.requestState||''));
 for(let i=0;i<2;i++)if(u.phase[i]){
 const w=H.isolation(b);try{const menu=arenaLegal(owner,w,i);A.ok(menu.includes(u.cmds[i]));legal++;
 if(u.phase[i]==='move'){const d=r.decisions.find(d=>d.rev===rev&&d.seat===i);A.ok(d);inspected++;A.equal(d.cmd,u.cmds[i]);A.ok(menu.includes(d.actor));
 if(d.readout){const ctx=S.makePublicContext(w.sides[i],reg[i],i,publicLines(w));A.equal(H.hash(ctx),d.public_context_sha256);if(!d.readout.tardy){const res=S.rank(model,w.dex,ctx,menu,d.actor,Infinity,{diagnostic});A.equal(res.choice,d.readout.choice);A.equal(res.choice,d.cmd);A.equal(!!res.unsupported,d.readout.unsupported);if(d.readout.gain!==null)A.ok(Math.abs(d.readout.gain-res.gain)<1e-9);readouts++;if(res.choice!==d.actor)changed++;}else A.equal(d.cmd,d.actor);}
 else A.equal(d.cmd,d.actor);}}
 finally{w.destroy();}}
 for(let i=0;i<2;i++)if(u.phase[i])A.ok(b.choose(b.sides[i].id,u.cmds[i]));}
 A.equal(inspected,r.decisions.length);A.equal(H.hash(publicLines(b)),r.terminal.sha);A.ok(b.ended);complete++;
 }finally{b.destroy();}}
 return {intended_attempts:attempts,complete,double_replayed:complete,no_menu_native_choices:commands,checked_native_menus:legal,public_readouts_reproduced:readouts,public_overrides_reproduced:changed};
}
if(require.main===module){const [p,m,lock,logDir]=process.argv.slice(2);const read=p=>JSON.parse(fs.readFileSync(p)),man=read(p),mod=read(m),l=read(lock);A.equal(crypto.createHash('sha256').update(fs.readFileSync(m)).digest('hex'),l.model_sha256);const rows=logDir.endsWith('.gz')?JSON.parse(z.gunzipSync(fs.readFileSync(logDir))):fs.readdirSync(logDir).filter(f=>/^\d{3}.json$/.test(f)).sort().map(f=>read(path.join(logDir,f)));console.log(JSON.stringify(audit(man,rows,mod,l.diagnostic),null,2));}
module.exports={audit};
