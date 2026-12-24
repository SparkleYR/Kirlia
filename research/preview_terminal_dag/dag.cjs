'use strict';
const {createHash}=require('node:crypto'),{ownRequest,menu}=require('../preview_breadth/raw-menu.cjs');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
/** Spectator-history and own-request information set; never use latent world IDs. */
function frame({publicLines,request,ownRegistration,seat,policy}){
 if(![0,1].includes(seat)||!Array.isArray(ownRegistration)||ownRegistration.length!==6||!Array.isArray(publicLines)||publicLines.some(x=>typeof x!=='string'||/^\|(?:split|request|choice|sideupdate|updatepoke)\|/.test(x)))throw Error('private or incomplete observation key');
 if(typeof policy!=='string'||!policy.length)throw Error('policy signature');const req=ownRequest(request,seat);
 // Fields originate only in the controlled registration. Full raw order is
 // meaningful; no canonicalizing swallowed raw targets or swapped slots.
 const own=structuredClone(ownRegistration);
 return {publicLines:[...publicLines],request:req,ownRegistration:own,seat,policy};
}
class DAG{
 constructor(){this.nodes=new Map();this.edges=new Set();this.visits=0;this.repeated=0;this.conflicts=0;this.policyKey='terminal-preview-public-action-v1';}
 digest(f){return hash([this.policyKey,f]);}
 observe(f,action,previous=null){const k=this.digest(f);if(!menu(f.request).includes(action))throw Error('raw action absent from public information set');this.visits++;
 if(this.nodes.has(k)){this.repeated++;if(this.nodes.get(k)!==action){this.conflicts++;throw Error('nonanticipative policy disagreement at identical public information');}}
 else this.nodes.set(k,action);if(previous)this.edges.add(previous.key+'|'+previous.action+'|'+k);return {key:k,action};}
 metrics(){return {nodes:this.nodes.size,edges:this.edges.size,visits:this.visits,repeated:this.repeated,conflicts:this.conflicts};}
}
module.exports={frame,DAG,hash};
