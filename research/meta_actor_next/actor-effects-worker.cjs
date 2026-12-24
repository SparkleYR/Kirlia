'use strict';
// Same raw-menu/deadline controller, versioned worker for source-proved
// type/binding effects. Unlike historic worker, never constructs an ambiguous
// binding duration/divisor world.
const {parentPort,workerData}=require('node:worker_threads'),U=require('../meta_ui_next/runtime.cjs'),{qualify}=require('./actor-fireboost.cjs'),{score}=require('./effects-sample.cjs');
if(workerData?.kind!=='kirlia-7aa-public-effects-actor'||!parentPort)throw Error('Owned offline worker only');
const owner=U.runtime();qualify(owner);
parentPort.on('message',q=>{try{
 if(q.nativeRevision!==U.PIN||![0,1].includes(q.seat)||!Number.isSafeInteger(q.revision)||!Array.isArray(q.publicLines)||!Array.isArray(q.ownTeam)||q.ownTeam.length!==6||!q.sample?.scenario||!q.sample?.ledger||!Number.isFinite(q.deadlineAt)||q.publicLines.some(x=>typeof x!=='string'||/^\|(?:split|request|choice|sideupdate)\|/.test(x)))throw Error('Invalid corrected public actor request');
 parentPort.postMessage({revision:q.revision,nativeRevision:U.PIN,ok:true,...score(owner,q)});
 }catch(e){parentPort.postMessage({revision:q?.revision,nativeRevision:U.PIN,ok:false,reason:e.message});}});
