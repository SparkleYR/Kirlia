'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const {load,CANDIDATE,OLD,FORMAT}=require('../native_migration/runtime.cjs'),N=require('../meta_ui_next/arena.cjs'),S=require('../meta_ui_next/scripted.cjs'),{boardState,policyBoard}=require('../meta_ui_next/annotations.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),I=require('./independent.cjs'),R=require('./ranker.cjs');
const {menu,visibleUpdate}=require('./raw-menu.cjs');
const root=path.resolve(__dirname,'../..'),newDir=process.env.KIRLIA_7AA,oldDir=process.env.KIRLIA_362D;
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),sig=x=>sha(JSON.stringify(x));
const cases=[{tag:'snow',index:2},{tag:'Garchomp-Z',index:4,garchomp:true},{tag:'rain',index:7},{tag:'general-fast',index:8},{tag:'Trick Room',index:10},{tag:'Commander',index:0,commander:true}];
const planned=cases.flatMap((c,j)=>[17321,23609].flatMap(seed=>[false,true].map(swap=>({j,...c,seed,swap}))));
function runtime(dir,rev){const owner=load(dir,rev),extract=require(path.join(dir,'dist/sim/battle.js')).extractChannelMessages;return {owner,lines:b=>extract(b.log.join('\n'),[0])[0].filter(l=>l&&l!=='|'&&!l.startsWith('|t:|'))};}
function battle(owner,c,teams){const rows=teams.map((team,i)=>({name:i?'Comparator':'Focal',team:structuredClone(team)}));if(c.swap)rows.reverse();return new owner.sim.Battle({formatid:FORMAT,p1:rows[0],p2:rows[1],seed:[1093,c.seed,541,Math.imul(c.seed,1719)&65535],send(){}});}
const actual=(o,c)=>N.fixture(o,c.index,!!c.garchomp,!!c.commander).teams;
function verify(owner,c,teams,receipt,lines){const b=battle(owner,c,teams);try{for(const x of receipt.steps){assert.equal(b.ended,false);assert.deepEqual(b.sides.map(s=>s.requestState||''),x.phase);for(const a of x.attempts)assert.equal(b.choose(b.sides[a.i].id,a.command),a.accepted);}assert.equal(b.ended,true);assert.equal(sig(lines(b)),receipt.hash);}finally{b.destroy();}}
function preview(c,b,i,j,pub){return !j&&c.commander?'team 4516':j&&c.commander?'team 5614':j&&c.garchomp?'team 6125':S.preview(b,i,pub);}
function metrics(r){return {chosen:r.chosen,reason:r.reason,status:r.status,comparisons:r.comparisons,rows:r.rows,columns:r.columns,boostProofs:r.boostProofs,mapped:r.mapped,nativeCalls:r.nativeCalls};}
function game(owner,c,lines){
 const teams=actual(owner,c),mapped=c.swap?[1,0]:[0,1],b=battle(owner,c,teams),steps=[],decisions=[],start=performance.now();let rev=0,oldChecks=0,mutations=0,permutations=0;
 try{
  while(!b.ended&&rev<180&&b.turn<100){
   const pubLines=lines(b),marks=b.sides.map(s=>s.requestState||''),cmd=[null,null];
   for(let i=0;i<2;i++){
    if(!marks[i])continue;const began=performance.now(),j=mapped[i],own=teams[j],{pub,swallowed}=boardState(owner,pubLines,own,i),legal=menu(b.sides[i].activeRequest);
    if(marks[i]==='teampreview')cmd[i]=preview(c,b,i,j,pub);
    else{
     const fallback=S.choose(b,i,legal,policyBoard(pub,swallowed));cmd[i]=fallback;
     if(!j&&marks[i]==='move'){
      const before=JSON.stringify(b.toJSON()),input={owner,b,i,ownTeam:own,publicLines:pubLines,revision:rev,legal,deadlineMs:Math.max(.01,3000-(performance.now()-began))};
      const r=I.rank(input),totalMs=performance.now()-began;
      assert.equal(JSON.stringify(b.toJSON()),before,'policy mutates actual game');mutations++;
      if(r.chosen&&legal.includes(r.chosen)&&totalMs<3000)cmd[i]=r.chosen;
      else if(r.chosen)Object.assign(r,{status:'fallback',chosen:null,reason:'outer deadline or native menu'});
      decisions.push({turn:b.turn,...r,actual:cmd[i],baseline:fallback,totalMs});
      // Directed permutation of unobserved opponent *private* moves/stats/held item;
      // no public line, own board, own request, supplied menu or hypothetical RNG change.
      if(!permutations&&r.status==='computed'){
       const clone=owner.clone(b);try{
        for(const mon of clone.sides[1-i].pokemon){
         mon.item='ironball';mon.set.item='Iron Ball';mon.storedStats.spe+=17;mon.set.evs.spe=0;
         mon.moveSlots.reverse();mon.baseMoveSlots.reverse();mon.set.moves.reverse();
        }
        assert.deepEqual(clone.sides[i].activeRequest,b.sides[i].activeRequest);
        assert.deepEqual(lines(clone),pubLines);
        let a=I.rank({...input,b:clone,deadlineMs:30000}),base=I.rank({...input,deadlineMs:30000});
        assert.deepEqual(metrics(a),metrics(base),'private opponent mutation changes forecast');permutations++;
       }finally{clone.destroy();}
      }
     }
    }
    assert.ok(legal.includes(cmd[i]),'native menu refused chosen command');
   }
   const attempts=[],retry=[];
   for(let i=0;i<2;i++)if(marks[i]){
    const request=structuredClone(b.sides[i].activeRequest),accepted=b.choose(b.sides[i].id,cmd[i]);
    attempts.push({i,command:cmd[i],accepted});
    if(!accepted){assert.deepEqual(lines(b),pubLines);visibleUpdate(request,b.sides[i].activeRequest,cmd[i]);retry.push(i);}
   }
   for(const i of retry){
    const began=performance.now(),j=mapped[i],own=teams[j],{pub,swallowed}=boardState(owner,pubLines,own,i),legal=menu(b.sides[i].activeRequest);
    let r=null;const fallback=S.choose(b,i,legal,policyBoard(pub,swallowed));
    if(!j&&marks[i]==='move')r=I.rank({owner,b,i,ownTeam:own,publicLines:pubLines,revision:rev,legal,deadlineMs:Math.max(.01,3000-(performance.now()-began))});
    const totalMs=performance.now()-began;
    const choice=r?.chosen&&totalMs<3000?r.chosen:fallback;
    if(r){if(r.chosen&&choice!==r.chosen)Object.assign(r,{status:'fallback',chosen:null,reason:'outer retry deadline'});decisions.push({turn:b.turn,retry:true,...r,actual:choice,baseline:fallback,totalMs});}
    const accepted=b.choose(b.sides[i].id,choice);attempts.push({i,command:choice,accepted});assert.ok(accepted,'second visible rejection; discard');
   }
   steps.push({phase:marks,cmd,attempts});rev++;
  }
  if(!b.ended)throw Error('Censored after 100 turns or 180 phases');
  const receipt={c,ok:true,native:owner.runtime.revision,winner:b.winner||'draw',turns:b.turn,hash:sig(lines(b)),steps,decisions,mutations,permutations,wallMs:performance.now()-start};
  verify(owner,c,teams,receipt,lines);return receipt;
 }finally{b.destroy();}
}
function oldParity(){
 const {owner}=runtime(oldDir,OLD),legacy=require('../../tools/strategy_eval.cjs');let rankChecks=0,gridChecks=0,degenerate=0;
 for(const c of planned.filter(c=>!c.swap&&c.seed===17321)){
  const b=battle(owner,c,actual(owner,c));try{
   // Compare exact same *projected* native state, not old private authoritative policy.
   const pub=boardState(owner,runtime(oldDir,OLD).lines(b),actual(owner,c)[0],0).pub;
   for(let i=0;i<2;i++)assert.ok(b.choose(b.sides[i].id,preview(c,b,i,i,pub)));
   for(let t=0;t<3&&!b.ended;t++){
    if(b.requestState!=='move'){const a=b.sides.map((s,i)=>s.requestState?arenaLegal(owner,b,i)[0]:null);for(let i=0;i<2;i++)if(a[i])assert.ok(b.choose(b.sides[i].id,a[i]));continue;}
    for(const i of [0,1])for(const k of ['heuristic','defensive','aggressive']){
     assert.deepEqual(R.rankPairs(b,b.sides[i],k),legacy.rankPairs(b,b.sides[i],k));rankChecks++;
    }
    const g=I.grid(owner,b);if(g.degenerate)degenerate++;else{assert.equal(g.ranked[0].command,legacy.independent(b,b.p1,{kind:'search'}));gridChecks++;}
    const a=b.sides.map((s,i)=>s.requestState?arenaLegal(owner,b,i)[0]:null);for(let i=0;i<2;i++)if(a[i])assert.ok(b.choose(b.sides[i].id,a[i]));
   }
  }finally{b.destroy();}
 }
 return {rankChecks,gridChecks,degenerate};
}
function imprison(){
 const {owner,lines}=runtime(newDir,CANDIDATE),f=require('./imprison-fixture.json'),teams=f.teams.map(t=>owner.sim.Teams.import(t)),rows=[];
 for(const [label,opening] of [['hidden',[['team 1234','team 5123'],['move 4, move 4','move 2, move 3']]],['revealed',[['team 1234','team 5123'],['move 4, move 4','move 3, move 3'],['move 3, move 4','move 2, move 3']]]]){
 const b=new owner.sim.Battle({formatid:FORMAT,p1:{name:'A',team:structuredClone(teams[0])},p2:{name:'B',team:structuredClone(teams[1])},seed:f.seed,send(){}});
 try{
  for(const pair of opening)for(let i=0;i<2;i++)assert.ok(b.choose(b.sides[i].id,pair[i]));
  const initial='move 4, move 4',reply='move 3, move 3',req=structuredClone(b.p1.activeRequest),before=menu(req),pub=lines(b),other=structuredClone(b.p2.activeRequest);
  assert.ok(before.includes(initial));assert.ok(menu(other).includes(reply));
  assert.equal(b.choose('p1',initial),false);const after=menu(b.p1.activeRequest);visibleUpdate(req,b.p1.activeRequest,initial);
  assert.ok(!after.includes(initial));assert.ok(after.length<before.length);
  assert.deepEqual(b.p2.activeRequest,other);assert.deepEqual(lines(b),pub);
  const r=I.rank({owner,b,i:0,ownTeam:teams[0],publicLines:pub,revision:99,legal:after,deadlineMs:3000});
  const {pub:board,swallowed}=boardState(owner,pub,teams[0],0),fallback=S.choose(b,0,after,policyBoard(board,swallowed));
  const choice=r.chosen||fallback;assert.ok(after.includes(choice));
  assert.equal(b.choose('p2',reply),true);assert.equal(b.choose('p1',choice),true);
  rows.push({label,before:before.length,after:after.length,...r,chosen:choice,reply,policyComputed:!!r.chosen});
 }finally{b.destroy();}
 }
 return rows;
}
function lock(){const files=['qualify.cjs','ranker.cjs','independent.cjs','raw-menu.cjs','imprison-fixture.json'].map(x=>'research/meta_independent_next/'+x).concat(['tools/recovery_projection.cjs','tools/recovery_actions.cjs','tools/recovery_slot_remap.cjs','tools/recovery_menu.cjs','tools/strategy_eval.cjs','research/md_rule_audit/flashfire_adapter.cjs','research/meta_ui_next/scripted.cjs','research/meta_ui_next/annotations.cjs','src/python/kirlia/simulator/live-model.cjs','research/shared_slate_holdout/panel.json','research/meta_only/registration-teams.json']);
 return {schema:'independent-next-qualification-1',scope:'corrected public independent policy mechanical/availability portability, not competitive strength',pins:[OLD,CANDIDATE],planned,source:Object.fromEntries(files.map(x=>[x,sha(fs.readFileSync(path.join(root,x)))]))};
}
function main(){const [op,dir]=process.argv.slice(2);if(op==='manifest'){console.log(JSON.stringify(lock(),null,2));return;}if(op==='controls'){console.log(JSON.stringify({old:oldParity(),imprison:imprison()},null,2));return;}if(op!=='run'||!dir)throw Error('manifest | controls | run NEW_DIR');const {owner,lines}=runtime(newDir,CANDIDATE);fs.mkdirSync(dir,{recursive:false});fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(lock(),null,2)+'\n',{flag:'wx'});
 for(const [k,c] of planned.entries()){
  const f=path.join(dir,String(k).padStart(3,'0')+'.json');fs.closeSync(fs.openSync(f+'.started','wx'));
  let r;try{r=game(owner,c,lines);}catch(e){r={c,ok:false,error:e.stack};}
  fs.writeFileSync(f,JSON.stringify(r)+'\n',{flag:'wx'});console.log(k,r.ok?r.winner+' '+r.decisions.filter(x=>x.status==='computed').length+'/'+r.decisions.length:r.error.slice(0,500));
 }
}
if(require.main===module)main();module.exports={runtime,battle,game,actual,verify,planned,lock,oldParity,imprison};
