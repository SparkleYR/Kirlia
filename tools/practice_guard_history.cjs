'use strict';
// Private to offline simulator practice. A native |-singleturn| activation,
// not a command or an attack being blocked, proves the user gained stall.
// Wide/Quick Guard increment stall but do NOT themselves roll against it.
const banners=new Map([
 ...['protect','detect','banefulbunker','burningbulwark','kingsshield','spikyshield','silktrap','obstruct'].map(m=>[m,'protect']),
 ...['endure','wideguard','quickguard','maxguard'].map(m=>[m,m]),
]);
const id=s=>String(s||'').replace(/^move: /i,'').toLowerCase().replace(/[^a-z0-9]/g,'');
function observe(row,k,what,turn){
 if(k==='move'){
  // Called moves have a public execution identity even when they are not
  // evidence of a moveslot. The two facts must stay separate.
  row.pendingGuard=banners.get(id(what))||null;
  row.pendingGuardTurn=turn;
 }else if(k==='-singleturn'&&row.pendingGuardTurn===turn&&row.pendingGuard===id(what)&&row.guardTurn!==turn){
  row.guardChain=row.guardTurn===turn-1?Math.min(6,row.guardChain+1):1;
  row.guardTurn=turn;row.pendingGuard=null;
 }
}
function clear(row){
 row.guardTurn=null;row.guardChain=0;row.pendingGuard=null;row.pendingGuardTurn=null;
}
module.exports={observe,clear};
