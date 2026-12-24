'use strict';
// Only this new local prototype opens the separate, exact corrected runtime.
// No change to the original bridge pin, actor workers or old trainer path.
const path=require('node:path'),fs=require('node:fs');
const {load,CANDIDATE,FORMAT}=require('../native_migration/runtime.cjs');
const ROOT=path.resolve(__dirname,'../..'),DIR=path.join(ROOT,'out','engine','md-next','upstream');
function runtime(){
 const marker=JSON.parse(fs.readFileSync(path.join(DIR,'kirlia-runtime.json'),'utf8'));
 if(marker.revision!==CANDIDATE||marker.format_id!==FORMAT||marker.scope!=='next-offline-mechanics-only')throw Error('Run python research/meta_ui_next/setup_native.py for the separate corrected runtime.');
 return load(DIR,CANDIDATE);
}
function publicLines(b){
 const native=require(path.join(DIR,'dist/sim/index.js'));
 if(!(b instanceof native.Battle))throw Error('Mixed native runtime refused');
 return require(path.join(DIR,'dist/sim/battle.js')).extractChannelMessages(b.log.join('\n'),[0])[0].filter(l=>l&&l!=='|'&&!l.startsWith('|t:|'));
}
module.exports={runtime,publicLines,PIN:CANDIDATE,FORMAT,DIR};
