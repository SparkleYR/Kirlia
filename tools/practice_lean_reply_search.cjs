'use strict';
// Only loaded by the completed offline practice driver/experiment worker.
const {runPolicy}=require('./practice_reply_search.cjs');
module.exports={runPolicy:(request,arm,emit,options)=>runPolicy(request,arm,emit,{...options,lean:true})};
