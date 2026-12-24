'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{aggregate}=require('./launcher-diagnostic.cjs');
test('local verification categories preserve counts, never private reason details',()=>{
 const result=aggregate({decisions:12,computed:5,fallbacks:7,reasons:{
  watchdog:1,'deadline':1,'unsupported public reconstruction: private detail':1,'Public binding uncertainty: internal proof':1,
  'public preparation failure: C:\\Users\\secret\\file':1,'worker-result':1,'some sensitive hidden field':1},
  effectDecisions:[{hidden:'do not serialize'}],privateRequest:'secret'});
 assert.deepEqual(result,{decisions:12,computed:5,fallbacks:7,reasonCounts:{'deadline-or-watchdog':2,'unsupported-public-reconstruction':1,'ambiguous-public-binding':1,'public-preparation-failure':1,'empty-or-unmapped-public-slate':1,'other-controller-failure':1}});
 assert.doesNotMatch(JSON.stringify(result),/private|hidden|secret|detail|proof/);
 assert.throws(()=>aggregate({decisions:12,computed:5,fallbacks:7,reasons:{deadline:1}}),/Unaccounted/);
 assert.deepEqual(aggregate({decisions:0,computed:0,fallbacks:0,reasons:{}}),{decisions:0,computed:0,fallbacks:0,reasonCounts:{}});
});
