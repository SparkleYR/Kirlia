'use strict'
module.exports=require('../src/python/kirlia/simulator/md_preview.cjs')
if(require.main===module) console.log(JSON.stringify(module.exports.initial()))
