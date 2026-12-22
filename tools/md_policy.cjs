'use strict'
module.exports=require('../src/python/kirlia/simulator/md_policy.cjs')
if(require.main===module) console.log(JSON.stringify(module.exports.initial()))
