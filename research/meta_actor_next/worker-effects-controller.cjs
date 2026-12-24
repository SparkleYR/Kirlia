'use strict';
// Preserve the exact frozen raw-request and absolute deadline controller.
const {Worker}=require('node:worker_threads'),path=require('node:path'),{Controller}=require('./worker-controller.cjs');
class EffectsController extends Controller{
 constructor({worker=()=>new Worker(path.join(__dirname,'actor-effects-worker.cjs'),{workerData:{kind:'kirlia-7aa-public-effects-actor'}}),now}={}){
  super({worker,...(now?{now}:{})});
 }
}
module.exports={EffectsController};
