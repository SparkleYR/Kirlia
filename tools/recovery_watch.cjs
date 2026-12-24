'use strict';
// Two-click local practice. Neither subprocess receives game-client data.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'out','watched-practice');
const pattern=/^practice-\d{8}T\d{9}Z-[a-f0-9]{12}\.json$/;
function select(mode,folder=dir,date=new Date(),seed=crypto.randomInt(65536)){
 if(mode==='watch'||mode==='survival'){
  fs.mkdirSync(folder,{recursive:true});const name='practice-'+date.toISOString().replace(/[-:.]/g,'')+'-'+crypto.randomBytes(6).toString('hex')+'.json';
  return ['--self-play',mode==='survival'?'--survival-challenger':'--actor','--bot-side','trainer','--opponent','tournament-draw','--seed',String(seed),'--save',path.join(folder,name)];
 }
 if(mode==='replay'){
  const last=fs.existsSync(folder)?fs.readdirSync(folder,{withFileTypes:true}).filter(x=>x.isFile()&&pattern.test(x.name)).map(x=>x.name).sort().at(-1):null;
  if(!last)throw Error('No saved watch match. Run Watch and save offline practice first.');
  return ['--replay',path.join(folder,last)];
 }
 throw Error('Choose watch, survival or replay');
}
function explicitSeed(raw){
 if(raw===undefined)return undefined;
 if(!/^(?:0|[1-9]\d{0,4})$/.test(raw)||Number(raw)>65535)throw Error('KIRLIA_PRACTICE_SEED must be an integer from 0 to 65535');
 return Number(raw);
}
if(require.main===module){
 try{if(process.argv.length!==3)throw Error('Expected just watch or replay');
  const mode=process.argv[2],a=select(mode,dir,new Date(),mode!=='replay'?explicitSeed(process.env.KIRLIA_PRACTICE_SEED):undefined);
  const p=spawnSync(process.execPath,[path.join(__dirname,'offline_arena.cjs'),...a],{cwd:root,stdio:'inherit',shell:false});
  if(p.error)throw p.error;if(p.status!==0)throw Error('Simulator exited before success could be confirmed; no automatic retry or overwrite.');
 }catch(e){console.error('Offline practice:',e.message);process.exitCode=1;}
}
module.exports={select,explicitSeed};
