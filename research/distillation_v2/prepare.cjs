'use strict';
// Read only explicitly declassified public-*.json label records. Teacher-world
// outcomes selected only for the target/mask, never passed to the encoder.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{runtime}=require('../../tools/offline_arena.cjs'),{N,encodeContext}=require('./encoder.cjs');
function labelTarget(row,encoded){
 const lookup=new Map(encoded.commands.map((c,i)=>[c,i])),inc=lookup.get(row.incumbent);
 if(inc===undefined||!Array.isArray(row.labels)||!row.legal.includes(row.incumbent))throw Error('Missing legal incumbent/labels');
 const seen=new Set(),obs=new Map();
 for(const label of row.labels){
  if(seen.has(label.action)||!lookup.has(label.action))throw Error('Nonlegal or duplicate teacher label');
  seen.add(label.action);
  if(!label.eligible)continue;
  const w=label.worlds;
  if(!Array.isArray(w)||w.length<2||w.some(z=>!Number.isInteger(z.samples)||z.samples<8||!Number.isFinite(z.delta)||!Number.isFinite(z.paired_net)||z.paired_won+z.paired_lost+z.paired_tie!==z.samples))throw Error('Malformed paired terminal evidence');
  const pos=w.every(z=>z.delta>=.125-1e-12&&z.paired_net>=3),neg=w.every(z=>z.delta<=-.125+1e-12&&z.paired_net<=-3);
  if(label.action===row.incumbent){obs.set(inc,{k:inc,d:0,sign:0,confidence:1});continue;}
  if(!pos&&!neg)continue;
  const sig=pos?1:-1,d=pos?Math.min(...w.map(z=>z.delta)):Math.max(...w.map(z=>z.delta));
  const confidence=Math.min(1,Math.min(...w.map(z=>z.samples))/16)*Math.min(...w.map(z=>Math.abs(z.paired_net)/z.samples));
  obs.set(lookup.get(label.action),{k:lookup.get(label.action),d,sign:sig,confidence});
 }
 if(!obs.has(inc)||obs.size<2)return {mask:[],targets:[],strong:[],weight:0};
 const rows=[...obs.values()].sort((a,b)=>a.k-b.k),v=rows.map(z=>Math.exp(z.d/.10)),sum=v.reduce((a,b)=>a+b,0);
 return {mask:rows.map(z=>z.k),targets:v.map(z=>z/sum),strong:rows.map(z=>z.sign),weight:Math.max(...rows.filter(z=>z.k!==inc).map(z=>z.confidence))};
}
function prepare(dir,manifestFile,output){
 const man=JSON.parse(fs.readFileSync(manifestFile)),groups=new Map(man.groups.map(g=>[g.id,g])),owner=runtime(),seen=new Set(),result=[];
 for(const file of fs.readdirSync(dir).filter(p=>/^public-\d+-\d+-\d+\.json$/.test(p)).sort()){
  const row=JSON.parse(fs.readFileSync(path.join(dir,file)));
  if(row.schema!=='teacher-transfer-1'||seen.has(row.id)||!groups.has(row.roster_group)||groups.get(row.roster_group).split!==row.split)throw Error('Unknown/mixed-split record '+file);
  seen.add(row.id);const common={id:row.id,group:row.roster_group,split:row.split,seat:row.context.seat,teacher_abstain:row.abstain_reason??null,teacher_preferred:row.preferred??null,paired_world_kind:row.paired_world_kind??null};
  try{
   const out=encodeContext(owner.dex??owner.sim.Dex.mod('champions'),row.context,row.legal,row.incumbent),targets=labelTarget(row,out);
   result.push({...common,commands:out.commands,keys:out.keys,x:out.x,inc:out.commands.indexOf(row.incumbent),label_count:row.labels.length,eligible_labels:row.labels.filter(a=>a.eligible).length,...targets});
  }catch(e){if(!/^Unsupported public|^Ambiguous public|^No verified target|^Ambiguous semantic native alias|^Unusable public move/.test(e.message))throw e;result.push({...common,unsupported:e.message});}
 }
 if(!result.length)throw Error('No public teacher rows found');
 fs.writeFileSync(output,JSON.stringify({schema:'kirlia-public-distill-1',names:N,manifest_sha256:crypto.createHash('sha256').update(fs.readFileSync(manifestFile)).digest('hex'),records:result}),{flag:'wx'});
 console.log(JSON.stringify({count:result.length,unsupported:result.filter(r=>r.unsupported).length,usable:result.filter(r=>r.mask?.length).length}));
}
module.exports={prepare,labelTarget};
if(require.main===module){const [d,m,o]=process.argv.slice(2);prepare(d,m,o);}
