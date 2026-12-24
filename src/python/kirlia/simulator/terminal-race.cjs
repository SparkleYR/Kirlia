'use strict';
const discovery={seed:[911,551,711,971],own:'aggressive',opponent:'aggressive'};
const confirmation=[
 {seed:[739,2457,3127,5525],own:'heuristic',opponent:'defensive'},
 {seed:[1729,3209,6011,7349],own:'heuristic',opponent:'aggressive'},
 {seed:[401,9211,107,1543],own:'aggressive',opponent:'heuristic'}
];
function race(rows,anchor,probe){
 const result={best:anchor,screened:0,confirmed:0,incomplete:0,baseline:[],alternative:[],exit:'no competing row'};
 if(rows.length<=1)return result;
 const score=(r,lane)=>{const w=probe(r,lane);if(w==null)result.incomplete++;return w;};
 const base=score(anchor,discovery);result.screened++;
 if(base==null||base===1){result.exit=base===1?'baseline wins discovery':'unfinished baseline';return result;}
 let challenger=null,top=base;
 for(const r of rows){if(r===anchor)continue;const u=score(r,discovery);result.screened++;
  if(u!=null&&u>top){challenger=r;top=u;if(top===1)break;}
 }
 if(!challenger){result.exit='no terminal gain in discovery';return result;}
 for(const l of confirmation){
  const old=score(anchor,l),next=score(challenger,l);result.confirmed++;
  result.baseline.push(old);result.alternative.push(next);
  if(old==null||next==null||old>next){result.exit='incomplete or adverse confirmation';return result;}
 }
 if(result.alternative.filter((v,i)=>v>result.baseline[i]).length>=2){result.best=challenger;result.exit='paired terminal gain';}
 else result.exit='insufficient confirmation';
 return result;
}
module.exports={race,discovery,confirmation};
