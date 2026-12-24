'use strict';
// Standalone corrected native runtime only; no older public parser or
// simulation constructor is used by this research experiment.
const path=require('node:path'),{load,CANDIDATE,FORMAT}=require('../native_migration/runtime.cjs'),{board,ruleCmd}=require('../../tools/offline_arena.cjs');
const root=process.env.KIRLIA_NATIVE_7AA;
if(!root)throw Error('Set KIRLIA_NATIVE_7AA to independently built corrected native root');
const owner=load(root,CANDIDATE),sim=owner.sim,dex=sim.Dex.mod('champions');
const native=require(path.join(path.resolve(root),'dist/sim/battle.js'));
function publicLines(b){if(!(b instanceof sim.Battle))throw Error('Mixed simulator battle refused');return native.extractChannelMessages(b.log.join('\n'),[0])[0].filter(l=>l&&l!=='|'&&!l.startsWith('|t:|'));}
module.exports={owner,sim,dex,FORMAT,publicLines,board,ruleCmd};
