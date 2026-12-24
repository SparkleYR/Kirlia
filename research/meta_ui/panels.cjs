'use strict';
// Read ONLY committed offline source snapshots. These are two different populations.
// The reported item shares never generate joint builds or change any action policy.
const prior=require('../meta_only/observed-sets.json'),ranked=require('../meta_only/ranked-garchomp.json');
function context(board,phase,lines){
 if(!['teampreview','move'].includes(phase)||!board.six.p2.includes('Garchomp')||phase==='move'&&!['p2a','p2b'].some(k=>board.active[k]?.species==='Garchomp'))return null;
 if(lines.some(s=>s.startsWith('|move|')||s.startsWith('|-mega|p2')||s.includes('|p2a: Garchomp|')&&/\|-(?:item|enditem)\||\[from\] item:/.test(s)||s.includes('|p2b: Garchomp|')&&/\|-(?:item|enditem)\||\[from\] item:/.test(s)))return null;
 const g=prior.species.garchomp,counts=Object.fromEntries(Object.keys(ranked.itemsPercent).map(item=>[item,g.sets.filter(x=>x.item===item).reduce((n,x)=>n+x.count,0)]));
 const tournament=Object.entries(counts).sort((a,b)=>b[1]-a[1]).map(([item,n])=>item+' '+n+'/'+g.total).join(', ');
 const ladder=Object.entries(ranked.itemsPercent).map(([name,pct])=>name+' '+pct+'%').join(', ');
 return {tournament:'Public tournament Garchomp registrations ('+prior.asOf+'): '+tournament+'.',ladder:ranked.season+' ranked doubles ('+ranked.date+'): '+ladder+'. Selected items; sample size unpublished.',attribution:'Battle data provided by Pokémon Champions Battle Data',sourceHome:'https://championsbattledata.com/'};
}
module.exports={context};
