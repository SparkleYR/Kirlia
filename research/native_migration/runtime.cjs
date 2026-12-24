'use strict';
// Separate research-only runtime adapter. The distributed bridge's pin and CLI
// are NOT changed; arbitrary revisions and dirty source are rejected. Used by
// these offline mechanical tests, never the practice app or external advisor.
const path=require('node:path'),fs=require('node:fs'),{execFileSync}=require('node:child_process');
const {Simulator}=require('../../src/python/kirlia/simulator/bridge.cjs');
const OLD='362d3972f02ecc7a1cf69de7d4415e37754202df';
const CANDIDATE='7aa073fb2e466ad984fa24619312f87e42543a46';
const FORMAT='gen9championsvgc2026regmd';
function load(directory,revision){
 if(![OLD,CANDIDATE].includes(revision))throw Error('Unapproved research native revision');
 const root=path.resolve(directory),git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true}).trim();
 if(git(['rev-parse','HEAD'])!==revision)throw Error('Wrong exact research native revision');
 git(['diff','--quiet','HEAD','--','sim','data','lib','config/formats.ts']);
 if(!fs.existsSync(path.join(root,'dist/sim/index.js')))throw Error('Separate verified source must be built first');
 if(revision===OLD)return new Simulator(root,FORMAT);
 // The new, explicitly vetted simulator is supplied to a dedicated local
 // bridge instance; the normal constructor continues to reject this revision.
 // No runtime switch is exported to stable entrypoints.
 const result=Object.create(Simulator.prototype);
 Object.assign(result,{runtime:{revision,patch:'1.3.0-research-7aa',regulation:'M-D'},formatId:FORMAT,sim:require(path.join(root,'dist/sim/index.js')),sessions:new Map(),serial:0});
 result.format();return result;
}
module.exports={load,OLD,CANDIDATE,FORMAT};
