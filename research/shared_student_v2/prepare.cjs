'use strict';
// Reads only declassified, public-prefix rows declared in the training and
// calibration split. Manifest is used only to verify provenance/grouping.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{runtime}=require('../../tools/offline_arena.cjs'),{preparation,names}=require('./features.cjs');
const manifestLock='4cf4ae441120e03437e470658f0137b8d024ba25b52012d89be0d53ae6a929ca',slateLock='7729ad2675d52d07a31dd99393030cfb3cbf9ed9492719797e5c72abc4a93e05';
const digest=b=>crypto.createHash('sha256').update(b).digest('hex'),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const EPS=1e-9;
function declassifyLabel(l){
 if(!l?.eligible)return null;
 if(!Array.isArray(l.worlds)||l.worlds.length<2)throw Error('No paired worlds');
 return l.worlds.map(w=>{
  if(!Number.isInteger(w.samples)||w.samples<8||!Number.isFinite(w.delta)||Math.abs(w.delta)>1+EPS||!Number.isFinite(w.paired_net)||w.paired_won+w.paired_lost+w.paired_tie!==w.samples)throw Error('Invalid teacher pairs');
  const d=w.paired_outcomes;
  if(!Array.isArray(d)||!Array.isArray(w.outcomes)||!Array.isArray(w.anchor_outcomes)||d.length!==w.samples||w.outcomes.length!==w.samples||w.anchor_outcomes.length!==w.samples||!d.every((n,i)=>[-1,-.5,0,.5,1].includes(n)&&[0,.5,1].includes(w.outcomes[i])&&[0,.5,1].includes(w.anchor_outcomes[i])&&n===w.outcomes[i]-w.anchor_outcomes[i])||Math.abs(d.reduce((a,b)=>a+b,0)-w.paired_net)>EPS||d.filter(v=>v>0).length!==w.paired_won||d.filter(v=>v<0).length!==w.paired_lost||!Number.isFinite(w.robust)||!Number.isFinite(w.anchor_robust)||Math.abs(w.robust-w.anchor_robust-w.delta)>EPS)throw Error('Unverifiable matched terminal outcomes');
  return {n:w.samples,robust:w.delta,net:w.paired_net};
 });
}
function convert(dex,row){
 if(row.schema!=='teacher-shared-slate-2'||!Array.isArray(row.labels))throw Error('Wrong source schema');
 const blank={id:row.id,group:row.roster_group,split:row.split,legal_count:row.legal.length};
 if(!Array.isArray(row.slate)||!row.slate.length){if(row.labels.some(l=>l.eligible))throw Error('Label without public slate');return {...blank,unsupported:row.abstain_reason||'no public slate'};}
 const f=preparation(dex,row.context,row.legal,row.incumbent);
 if(!same(f.commands,row.slate))throw Error('Public slate mismatch '+row.id);
 const label=new Map(row.labels.map(l=>[l.action,l]));if(label.size!==row.labels.length||[...label.keys()].some(k=>!f.commands.includes(k)))throw Error('Duplicate/non-slate label');
 const y=f.commands.map(cmd=>declassifyLabel(label.get(cmd)));
 if(y.some(Boolean)){
  const blocks=row.block_indices,check=(a)=>{const strata=[0,1,2,3].map(s=>a.filter((_,i)=>blocks[i]%4===s));if(strata.some(z=>!z.length))throw Error('Missing reply stratum');const means=strata.map(z=>z.reduce((h,v)=>h+v,0)/z.length);return .65*means.reduce((h,v)=>h+v,0)/4+.35*Math.min(...means);};
  if(!Array.isArray(blocks)||blocks.length!==row.block_count||blocks.length>16||new Set(blocks).size!==blocks.length||blocks.some((v,i)=>!Number.isInteger(v)||v<0||v>15||i&&v<=blocks[i-1]))throw Error('Invalid common paired-block index');
  const incumbent=label.get(row.incumbent);
  for(const l of label.values())if(l.eligible)for(const [world,w] of l.worlds.entries()){
   if(blocks.length!==w.samples||!same(w.anchor_outcomes,incumbent?.worlds?.[world]?.outcomes)||Math.abs(check(w.anchor_outcomes)-w.anchor_robust)>EPS||Math.abs(check(w.outcomes)-w.robust)>EPS)throw Error('Misaligned root paired evidence or robust target');
  }
 }
 if(y[0]?.some(w=>Math.abs(w.net)>EPS||Math.abs(w.robust)>EPS)||!y[0]&&y.some(Boolean))throw Error('Invalid paired anchor');
 return {...blank,commands:f.commands,x:f.x,y};
}
function prepare(dir,mf,out){
 const raw=fs.readFileSync(mf),sha=digest(raw),s=digest(fs.readFileSync(require.resolve('../shared_slate_v2/slate.cjs')));
 if(sha!==manifestLock||s!==slateLock)throw Error('Frozen source hash mismatch');
 const m=JSON.parse(raw),groups=new Map(m.groups.map(g=>[String(g.id),g.split])),owner=runtime(),dex=owner.sim.Dex.mod('champions'),seen=new Set(),records=[];
 for(const file of fs.readdirSync(dir).sort()){
  const match=/^public-(\d+)-\d+-\d+\.json$/.exec(file);if(!match)continue;
  const split=groups.get(match[1]);if(!split)throw Error('Unknown group');
  if(!['train','calibrate'].includes(split))continue; // never open teacher diagnostic test
  const row=JSON.parse(fs.readFileSync(path.join(dir,file)));
  if(String(row.roster_group)!==match[1]||row.split!==split||seen.has(row.id))throw Error('Invalid split/group/duplicate');seen.add(row.id);records.push(convert(dex,row));
 }
 const expectedBytes=fs.readFileSync(path.join(__dirname,'train-cal-expected-ids.json'));
 if(digest(expectedBytes)!=='7a88924b1def06ec3f62c68054b16147463b4e63cc2acc9269f67dc8a9c52052'||!same([...seen].sort(),JSON.parse(expectedBytes).sort()))throw Error('Incomplete predeclared train/calibrate subset. Extract all declassified public rows first.');
 fs.writeFileSync(out,JSON.stringify({schema:'shared-public-prepared-2',names,manifest_sha256:sha,slate_sha256:s,records}),{flag:'wx'});
 console.log(JSON.stringify({records:records.length,groups:new Set(records.map(r=>r.group)).size,unsupported:records.filter(r=>r.unsupported).length}));
}
module.exports={prepare,convert,declassifyLabel,manifestLock,slateLock};
if(require.main===module)prepare(...process.argv.slice(2));
