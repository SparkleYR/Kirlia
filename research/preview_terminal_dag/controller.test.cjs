'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),C=require('./controller.cjs'),P=require('./panel.json');
test('real warm worker emits valid stock before terminal refinement under exact 3s clock',async()=>{const s=await C.start();try{let initial=null;const r=await s.choose(P.groups[0].variants[0],P.groups[1].species,1,3000,{onFirst:x=>{assert(!initial);initial=x;}});assert(initial?.order===r.anchor&&initial.revision===1);assert(r.nodes<=480);assert(r.finalMs>=initial.firstMs);assert(r.stats||r.parentTimeout);}finally{await s.close();}});
