'use strict';
// The actual simulator is used ONLY to submit a selected command. We never
// probe native Side.choose to decide which options to show or shortlist.
const {createHash}=require('node:crypto'),{menu,ownRequest,visibleUpdate}=require('./raw-menu.cjs');
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex'),SIDES=['p1','p2'],MAX_UPDATES=1;
const visible=(b,i)=>ownRequest(b.sides[i].activeRequest,i);
function options(b,i){const request=visible(b,i);return {request,legal:menu(request)};}
function applyVisibleRequest(clone,i,request){
 // Native serialization/restoration may recreate or normalize a request
 // using authoritative effect state. In particular a post-Unavailable
 // request must not be replaced by the clone's reconstructed native menu.
 // Restore exactly the acknowledged own snapshot, with public Dex move names
 // for the local console. No native transport-only disabling source provided.
 const copy=structuredClone(request);
 for(const slot of copy.active||[])if(slot)for(const move of slot.moves||[])move.move=clone.dex.moves.get(move.id).name;
 clone.sides[i].activeRequest=copy;
 if(JSON.stringify(visible(clone,i))!==JSON.stringify(request))throw Error('Own visible request snapshot changed during clone hydration');
}

function otherIntegrity(b,i){
 // Trusted authoritative coordinator verifies only the unchanged digest. It is
 // never sent into policy, worker, page, target mapper or exported spectator log.
 const s=b.toJSON().sides[1-i];
 return sha({choice:s.choice,request:b.sides[1-i].activeRequest,state:b.sides[1-i].requestState});
}
function submit(b,i,command,publicLines){
 const before=options(b,i);if(!before.legal.includes(command))throw Error('Choice outside current own-request raw menu');
 const pub=sha(publicLines(b)),turn=b.turn,phase=b.sides[i].requestState,other=otherIntegrity(b,i),id=SIDES[i];
 let unavailable=false,update=false,accepted;const send=b.send;
 // Read only the legitimate native actor-directed error/request *type*, never
 // a hidden disabledSource or another seat's private message.
 b.send=function(type,data,...rest){
  if(type==='sideupdate'&&typeof data==='string'&&data.startsWith(id+'\n')){
   const message=data.slice(id.length+1);
   if(message.startsWith('|error|[Unavailable choice]'))unavailable=true;
   if(message.startsWith('|request|'))update=true;
  }
  return send.call(this,type,data,...rest);
 };
 try{accepted=b.choose(id,command);}finally{b.send=send;}
 const base={seat:i,command,accepted:!!accepted,before:sha(before.request),menuBefore:before.legal.length};
 if(accepted)return base;
 if(!unavailable||!update)throw Error('Native choice was not accepted and no legitimate updated own request arrived. No hidden-state fallback or probing attempted.');
 if(b.ended||b.turn!==turn||b.sides[i].requestState!==phase||sha(publicLines(b))!==pub)throw Error('Unexpected public battle advance during unavailable decision');
 if(otherIntegrity(b,i)!==other)throw Error('Other actor pending choice or request changed during unavailable decision');
 const after=options(b,i);visibleUpdate(before.request,after.request,command);
 return {...base,after:sha(after.request),menuAfter:after.legal.length,ownUnavailable:true};
}
function budgets(limit){let left=[limit,limit];return {remaining:i=>Math.max(0,Math.floor(left[i])),charge(i,ms){if(!Number.isFinite(ms)||ms<0)throw Error('Invalid actor budget charge');left[i]=Math.max(0,left[i]-ms);},snapshot:()=>left.map(x=>Math.max(0,Math.floor(x)))};}
async function runPhase(b,{publicLines,propose,onUnavailable=()=>{},deadlineMs=3000,isMetered=()=>false,now=()=>performance.now()}){
 const phase=b.sides.map(s=>s.requestState||''),initial=[null,null],final=[null,null],attempts=[],budget=budgets(deadlineMs),retries=[0,0],deadlines=[null,null];
 const remaining=i=>Math.min(budget.remaining(i),deadlines[i]===null?deadlineMs:Math.max(0,Math.floor(deadlines[i]-now())));
 async function ask(i){
  if(isMetered(i,phase[i])&&deadlines[i]===null)deadlines[i]=now()+deadlineMs;
  const view=options(b,i),q=await propose({i,...view,retry:retries[i],remainingMs:remaining(i)});
  if(q==null||q.command==null)return null;
  budget.charge(i,q.chargedMs??0);
  if(!view.legal.includes(q.command))throw Error('Policy selected outside own visible request');
  return q.command;
 }
 // Compute both proposals without any pending opposing choice. A subsequent
 // actor-only update cannot trigger the other policy or alter its raw command.
 for(let i=0;i<2;i++)if(phase[i]){
  initial[i]=await ask(i);if(initial[i]===null)return {phase,initial,commands:final,attempts,retries,budgetRemaining:[0,1].map(remaining),stopped:true};
 }
 for(let i=0;i<2;i++)if(phase[i]){
  let choice=initial[i];
  for(;;){
   const record=submit(b,i,choice,publicLines);attempts.push(record);
   if(record.accepted){final[i]=choice;break;}
   retries[i]++;if(retries[i]>MAX_UPDATES)throw Error('Repeated unavailable choices exceeded the bounded own-request update guard');
   await onUnavailable({i,retry:retries[i],record,remainingMs:remaining(i)});
   choice=await ask(i);if(choice===null)return {phase,initial,commands:final,attempts,retries,budgetRemaining:[0,1].map(remaining),stopped:true};
  }
 }
 return {phase,initial,commands:final,attempts,retries,budgetRemaining:[0,1].map(remaining),stopped:false};
}
function verifyPhase(b,row,publicLines){
 if(JSON.stringify(b.sides.map(s=>s.requestState||''))!==JSON.stringify(row.phase))throw Error('Replay phase mismatch');
 if(!Array.isArray(row.attempts))throw Error('Expected actual submitted request sequence');
 const done=new Set();
 for(const old of row.attempts){
  if(done.has(old.seat))throw Error('Accepted opposing choice resubmitted during replay');
  const result=submit(b,old.seat,old.command,publicLines);
  if(JSON.stringify(result)!==JSON.stringify(old))throw Error('Native request/update replay diverged');
  if(old.accepted){done.add(old.seat);if(row.commands[old.seat]!==old.command)throw Error('Replay final raw choice mismatch');}
 }
 if(row.phase.some((p,i)=>!!p!==done.has(i)))throw Error('Replay missing accepted choice');
}
module.exports={options,visible,applyVisibleRequest,submit,runPhase,verifyPhase,budgets,MAX_UPDATES};
