'use strict';
// Per-decision exact public action cache; never cache true native transitions,
// hidden state, payoff, RNG, actual opponent seed or pending choice. The
// canonical string itself is the key; SHA is diagnostics only.
const {createHash}=require('node:crypto'),{menu,ownRequest}=require('../meta_independent_next/raw-menu.cjs');
const VERSIONS={actor:'3bf59e6bbdc9ceb03c730b85e5a6b1afb0e25d63d38278876f28f65ab069d4e9',independent:'b1ab1339d3934e83c21964fb9d244667f357e16005a46337d0fdef6aef1121ae','independent-nominations':'e46f8b42062a599e7a2f66563ba8ff3daaea66e5bd499dcbadd8842b16198018'};
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>[k,stable(x[k])])):x;
function key({policy,seat,turn,publicPrefix,ownRegistration,ownRequest:raw,revision}){
 if(!VERSIONS[policy]||![0,1].includes(seat)||turn!==1||!Number.isInteger(revision)||!Array.isArray(ownRegistration)||ownRegistration.length!==6||!Array.isArray(publicPrefix)||publicPrefix.some(l=>typeof l!=='string'||/^\|(split|request|choice|sideupdate|updatepoke)\|/.test(l)))throw Error('Exact T1 own/public cache key required');
 const request=ownRequest(raw,seat);
 return JSON.stringify(stable({policy,version:VERSIONS[policy],native:'7aa073fb2e466ad984fa24619312f87e42543a46',seat,turn,revision,publicPrefix,ownRegistration,request,legal:menu(request),policySeed:policy==='actor'?'fixed actor-native setup':'fixed independent native setup; grid seed 101/827/turn/513'}));
}
const hash=k=>createHash('sha256').update(k).digest('hex');
class ReplyCache{
 constructor(){this.map=new Map();this.hits=0;}
 get(frame,remainingMs){if(remainingMs<=0)return null;const v=this.map.get(key(frame));if(!v)return null;this.hits++;return structuredClone(v);}
 put(frame,result,remainingMs){if(remainingMs<=0||result?.status!=='computed'||!result.chosen||!menu(ownRequest(frame.ownRequest,frame.seat)).includes(result.chosen))return false;const k=key(frame);const old=this.map.get(k);const value={chosen:result.chosen,status:'computed',reason:'complete cached public choice',sourcePolicy:frame.policy};if(old&&old.chosen!==value.chosen)throw Error('Identical own-public key produced distinct choices');this.map.set(k,value);return true;}
}
module.exports={key,hash,ReplyCache,VERSIONS};
