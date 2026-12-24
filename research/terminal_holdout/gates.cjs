'use strict';
// Predicates only. Never launch native games if inputs/evidence are incomplete.
// Distinct event and six identity are CHECKED, not inferred from endpoint names.
const fs=require('node:fs');
function sources(s){
 const rows=s.selected||[],events=new Set(rows.map(r=>r.event)),organizers=new Set(rows.map(r=>r.organizer)),accounts=new Set(rows.map(r=>r.account));
 const six=new Set(rows.map(r=>r.identity.join('/')));return {count:rows.length,events:events.size,organizers:organizers.size,strict:events.size===rows.length&&organizers.size===rows.length&&accounts.size===rows.length&&six.size===rows.length};
}
function gate({selection,dev=null,board=null}){
 const p=sources(selection),reject=[];
 if(!p.strict)reject.push('duplicate selected account/organizer/event/identity');
 if(p.count<12)reject.push('fewer than twelve independent registrations for held board stage');
 if(!dev||dev.status!=='complete'||!(dev.planned>0)||dev.planned!==dev.verified||!(dev.pairedGameDelta>0)||!(dev.actualChangedBoards>0)||!Number.isFinite(dev.extraGenericFallbackPP)||dev.extraGenericFallbackPP>0||dev.criticalFailures!==0||!dev.frozenCandidateSha256?.match(/^[a-f0-9]{64}$/))reject.push('no accepted frozen development result');
 const boardReady=reject.length===0,whole=[...reject];
 if(p.count<24)whole.push('fewer than twelve further held full-game sources');
 if(!board||board.status!=='complete'||!Number.isSafeInteger(board.planned)||board.planned<1||board.planned!==board.verified||!Number.isSafeInteger(board.changedBoards)||board.changedBoards<10||!Number.isFinite(board.pairedWinDeltaPP)||board.pairedWinDeltaPP<5||!(board.lowerRosterIntervalPP>0)||board.severePolicyRegression!==false)whole.push('held board intervention/outcome gate unmet');
 return {boardReady,wholeGameReady:!whole.length,sources:p,blockedBoard:reject,blockedWhole:whole};
}
if(require.main===module){
 const args=process.argv.slice(2),load=x=>x&&JSON.parse(fs.readFileSync(x));console.log(JSON.stringify(gate({selection:load(args[0]),dev:load(args[1]),board:load(args[2])}),null,2));
}
module.exports={gate,sources};
