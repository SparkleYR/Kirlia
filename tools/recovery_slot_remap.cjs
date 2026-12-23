'use strict';
// Isolated controller experiment: repair only the coordinate lost when a
// standalone world compacts one living slot B actor into projected slot A.
// Never infer, reorder or retarget an action by enemy hidden information.
const {normalize,menuPub}=require('./recovery_projection.cjs');
const {menuMap,key}=require('./recovery_actions.cjs');
const {publicLines}=require('./offline_arena.cjs');
const id=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const hpKnown=x=>{const q=/^(\d+)\/(\d+)(?: [a-z]+)?$/.exec(String(x||''));return !!q&&+q[2]>0&&+q[1]>0&&+q[1]<=+q[2];};
function plan(side,legal,publicBoard){
 if(side.requestState!=='move'||side.activeRequest?.wait||side.active?.length!==2||!Array.isArray(legal)||!legal.length)return null;
 const [empty,actor]=side.active;
 if(empty&&(!empty.fainted||empty.hp!==0)||!actor||actor.fainted||!(actor.hp>0)||actor.transformed||actor.illusion||actor.volatiles?.commanding||actor.volatiles?.commanded)return null;
 const species=id(actor.species?.id);if(!species)return null;
 if((side.pokemon||[]).filter(m=>id(m?.species?.id)===species).length!==1)return null;
 // True native menu explicitly confirms a pass in A and a real action in B.
 if(!legal.every(c=>{const p=c.split(',');return p.length===2&&p[0].trim()==='pass'&&/^(?:move|switch) /.test(p[1].trim());}))return null;
 const pub=menuPub(side,publicBoard),commands=menuMap(side,legal,pub);
 return {species,actual:1,projected:0,commands,pub,own:side.id,legal:new Set(legal)};
}
function projectionMatches(request,p){
 return !!(request?.scenarios?.length&&request.scenarios.every(s=>Array.isArray(s.own)&&s.own.length===1&&id(s.own[0].species)===p.species)&&
   request.ledger?.pokemon?.own?.[p.species]?.fainted===false&&request.ledger.pokemon.own[p.species].hp>0);
}
function trueTarget(p,a){
 if(a.kind==='switch')return !a.target&&!a.target_side;
 if(a.kind!=='move')return false;
 if(a.target==null)return a.target_side==null;
 if(!['ally','foe'].includes(a.target_side))return false;
 const side=a.target_side==='ally'?p.own:(p.own==='p1'?'p2':'p1'),targets=Object.entries(p.pub.active).filter(([k,v])=>k.startsWith(side)&&id(v?.species)===id(a.target));
 // Even an apparently faint duplicate is ambiguous in an identity-based key.
 return targets.length===1&&hpKnown(targets[0][1].hp);
}
function remapRow(row,p,request){
 if(!p||!projectionMatches(request,p)||!Array.isArray(row)||row.length!==1)return null;
 const a=row[0];if(a.slot!==p.projected||id(a.actor)!==p.species||!trueTarget(p,a))return null;
 const mapped=[{...a,slot:p.actual}],choice=p.commands.get(key(mapped));
 if(!choice||!p.legal.has(choice))return null;
 return {actions:mapped,choice};
}
function inverseRow(row,p,request){
 if(!p||!projectionMatches(request,p)||!Array.isArray(row)||row.length!==1||row[0].slot!==p.actual||id(row[0].actor)!==p.species||!trueTarget(p,row[0]))return null;
 const c=p.commands.get(key(row));if(!c||!p.legal.has(c))return null;
 return [{...row[0],slot:p.projected}];
}
function empty(reason){return {choice:null,incumbent:null,stale:false,reason,completion:{reason},nodes_observed_at_cutoff:0,node_count_lower_bound:false,timed_out:false,
 dispatch_ms:null,worker_cold:false,worker_ready_ms:null};}
function wrap(w,b,i,legal,telemetry={}){
 const side=b.sides[i],p=(()=>{
  // Cheap gate: ordinary full slots never scan spectator history.
  if(side.requestState!=='move'||side.active?.length!==2||side.active[0]&&!side.active[0].fainted||!side.active[1]||side.active[1].fainted)return null;
  const n=normalize(publicLines(b));if(n.issues.length)return null;
  const active={};for(const [k,r] of Object.entries(n.raw))if(r)active[k]={species:r.species,hp:r.hp};
  return plan(side,legal,{active});
 })();
 if(!p)return w;
 telemetry.slot_remap_eligible=true;telemetry.slot_remap_seed_rows=0;telemetry.slot_remap_verifier_rows=0;telemetry.slot_remap_selected=false;
 return {
  invalidate:r=>w.invalidate(r),isCurrent:r=>w.isCurrent(r),drain:()=>w.drain(),
  async decide(args){
   const verify=args.arm==='recovery-verify',req=args.request;
   if(!projectionMatches(req,p))return w.decide(args);
   let request=req;
   if(verify){
    const projected=(req.candidates||[]).map(row=>inverseRow(row,p,req));
    if(projected.length<2||projected.some(a=>!a)){telemetry.slot_inverse_rejected=true;return empty('incompatible compact-slot verification');}
    request={...req,candidates:projected};telemetry.slot_inverse_rows=projected.length;
   }
   let remappedChoices=new Set();
   return w.decide({...args,request,
    map(raw){
     remappedChoices=new Set();
     const rows=raw?.[0]?.slate;if(!Array.isArray(rows))return args.map(raw);
     const translated=rows.flatMap(row=>{
      const x=remapRow(row,p,request);
      if(!x)return [];
      remappedChoices.add(x.choice);telemetry[verify?'slot_remap_verifier_rows':'slot_remap_seed_rows']++;
      return [x.actions];
     });
     // No unmapped projected-coordinate row is silently substituted.
     return args.map([{...raw[0],slate:translated}]);
    },
    onIncumbent:args.onIncumbent?e=>{if(remappedChoices.has(e.choice)&&w.isCurrent(e.state_revision))telemetry.slot_remap_selected=true;args.onIncumbent(e);}:undefined});
  }
 };
}
module.exports={plan,projectionMatches,remapRow,inverseRow,wrap};
