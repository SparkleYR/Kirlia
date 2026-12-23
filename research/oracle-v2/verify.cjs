'use strict';
// Verify saved native command transcripts without importing any teacher, search
// results, timing, policy-produced wins or using their random streams to act.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {owner,sim,step}=require('../../tools/strategy_eval.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{publicLines}=require('../../tools/offline_arena.cjs');
const rows=require('../../tests/fixtures/competitive/md-synthetic-v1.json').rosters;
function replay(file){
 const r=JSON.parse(fs.readFileSync(file)),pr=r.match.map(id=>rows.find(x=>x.id===id)?.team);
 if(pr.some(x=>!x)||![0,1].includes(r.focus)||!Number.isInteger(r.seed)||!Array.isArray(r.actions)||r.actions.length>512)throw Error('unrecognized synthetic transcript');
 if(r.focus)pr.reverse();const b=new sim.Battle({formatid:owner.format().id,seed:[113,r.seed,977,7619],p1:{name:r.focus?'Reference':'Focus',team:structuredClone(pr[0])},p2:{name:r.focus?'Focus':'Reference',team:structuredClone(pr[1])}});
 try{for(const cs of r.actions){if(b.ended||cs.length!==2)throw Error('unexpected extra action');for(const [i,s] of b.sides.entries())if(s.requestState?!arenaLegal(owner,b,i).includes(cs[i]):cs[i]!==null)throw Error('illegal recorded command');step(b,cs);}
 const hash=createHash('sha256').update(JSON.stringify(publicLines(b))).digest('hex'),point=b.winner==='Focus'?1:b.winner?0:.5;
 if(!b.ended||b.turn!==r.turns||point!==r.win||hash!==r.sha256)throw Error('replay mismatch');return {file:path.basename(file),turn:b.turn,winner:b.winner,public_sha256:hash};
 }finally{b.destroy();}
}
if(require.main===module){if(!process.argv[2])throw Error('Expected one or more saved synthetic JSON paths');for(const f of process.argv.slice(2))console.log(JSON.stringify(replay(f)));}
module.exports={replay};
