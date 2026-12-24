'use strict';
// These bounds can ONLY reject already impossible gates. They assign no
// likelihood to missing results and cannot approve an incomplete criterion.
const eps=1e-12,total=a=>a.reduce((x,y)=>x+y,0);
function openingReject(d,N){
 if(d.some(v=>v<-.35))return {criterion:'observed downside below fixed floor',observed:Math.min(...d),limit:-.35};
 const upper=(total(d)+2*(N-d.length))/N;
 if(upper<.08-eps)return {criterion:'all remaining max +2 still below mean floor',upper,limit:.08};
 return null;
}
function terminalReject(rows,complete,anchor,challenger){
 const ds=rows.map(r=>r.vals[challenger]-r.vals[anchor]),n=complete.length;
 const upper=(total(ds)+n-ds.length)/n;if(upper<.25-eps)return {criterion:'all remaining max +1 still below terminal gain floor',upper,limit:.25};
 for(const key of ['world','four','style','swap'])for(const val of new Set(complete.map(x=>x[key]))){
 const N=complete.filter(x=>x[key]===val).length,local=ds.filter((_,i)=>rows[i].c[key]===val),bound=(total(local)+N-local.length)/N;
 if(bound<-eps)return {criterion:'all remaining max +1 still fail terminal stratum',key,val,upper:bound,limit:0};
 }return null;
}
module.exports={openingReject,terminalReject};
