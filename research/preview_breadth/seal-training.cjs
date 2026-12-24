'use strict';
// Materialize the archived training-only recipe without rewriting the frozen panel.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {fitAndPanel}=require('./panel.cjs'),{clean}=require('./sanitize-training.cjs');
const sha=x=>createHash('sha256').update(x).digest('hex');
const root=path.join(__dirname,'../../out');
const {training}=fitAndPanel();
const outputs=[
 ['preview-training.json',JSON.stringify(training),'e28548e3ba4a35b0a3a61fd7f105caaad28cc17d94a215015cdd2f8f50176c62'],
 ['preview-training-clean.json',JSON.stringify(clean(training)),'b9f16d28babda197ca87396e87a471267b4c385b64ce4ae085f645911cd7c8d6']
];
fs.mkdirSync(root,{recursive:true});
for(const [name,bytes,hash] of outputs){
 if(sha(bytes)!==hash)throw Error('Frozen training reconstruction differs: '+name);
 const p=path.join(root,name);
 if(fs.existsSync(p)){if(sha(fs.readFileSync(p))!==hash)throw Error('Existing training artifact differs: '+name);}
 else fs.writeFileSync(p,bytes,{flag:'wx'});
 console.log(name,hash);
}
