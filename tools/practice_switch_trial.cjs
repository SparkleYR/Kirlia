'use strict';
// Predeclared paired panel, fixed before seeing any outcomes. First six
// distinct events from the published progress registrations, not the six
// recovery registrations used for the previous survival experiment.
const {game}=require('./practice_survival_trial.cjs');
const {start}=require('./practice_survival_bot.cjs');
const fs=require('node:fs'),crypto=require('node:crypto'),zlib=require('node:zlib');
const manifest=require('../tests/fixtures/competitive/md-progress-holdout-v1.json');
const buf=zlib.gunzipSync(fs.readFileSync(require.resolve('../tests/fixtures/competitive/md-progress-holdout-v1.json.gz')));
if(crypto.createHash('sha256').update(buf).digest('hex')!==manifest.sha256)throw Error('Progress roster mismatch');
const regs=JSON.parse(buf).regs,ids=regs.slice(0,6).map(x=>x.id),seeds=[60317,61987];
function design(id){
 const i=ids.indexOf(id),reg=regs.find(x=>x.id===id);if(i<0)throw Error('Unknown registration');
 return seeds.flatMap((seed,j)=>[0,1].flatMap(seat=>{const order=['prior','entry'];if((i+j+seat)%2)order.reverse();
  return order.map(arm=>({id,seed,seat,bring:reg.orders[j],arm}));}));
}
async function main(){const [file,...group]=process.argv.slice(2);if(!group.length)throw Error('Usage: output.jsonl progress-1 ...');
 const fd=fs.openSync(file,'wx');try{for(const cell of group.flatMap(design)){
  const opt={opponentPaste:regs.find(x=>x.id===cell.id).team,startControlled:o=>start({...o,actor:false,'survival-challenger':true},{entryRisk:cell.arm==='entry'})};
  let r;try{r=await game(cell,opt);}catch(e){r={error:String(e.stack)};}
  fs.writeSync(fd,JSON.stringify({...cell,...r})+'\n');fs.fsyncSync(fd);console.log(cell.id,cell.seed,cell.seat,cell.arm,r.score??r.error);
 }}finally{fs.closeSync(fd);}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});module.exports={design,ids,seeds};
