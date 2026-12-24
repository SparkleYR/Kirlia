'use strict';
const fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks'),{owner,sim,rankPairs,step}=require('../../tools/strategy_eval.cjs'),{createPosition}=require('../../tools/practice_native_position.cjs'),{arenaLegal}=require('../../tools/recovery_menu.cjs'),{actions,privateWorldBoard}=require('../../tools/recovery_actions.cjs'),{ruleCmd}=require('../../tools/offline_arena.cjs'),{cases}=require('./cases.cjs');
const race=require(process.env.KIRLIA_DEV_RACE?path.resolve(process.env.KIRLIA_DEV_RACE):'../terminal_race/race.cjs');
const seeds={nominate:[60943,61357],check:[65413,1091]},styles=['aggressive','defensive'];
function instantiate(row,wi){
 const b=createPosition(owner,row.scenarios[wi],row.ledger,wi);if(!row.replacement)return b;
 const l=[0,1].map(i=>arenaLegal(owner,b,i));const choose=(i,mid)=>l[i].find(c=>{const m=/^move (\d+) 1, pass$/.exec(c);return m&&b.sides[i].activeRequest?.active?.[0].moves[+m[1]-1].id===mid;});
 const pre=row.preceding||[choose(0,'flareblitz'),choose(1,'dragonpulse')];if(!pre.every(Boolean))throw Error('preceding move missing '+JSON.stringify(l));
 step(b,pre);if(b.p1.requestState!=='switch')throw Error('preceding native turn did not force replacement');return b;
}
function menu(b,i){if(!b.sides[i].requestState)return [];const q=owner.clone(b);try{return arenaLegal(owner,q,i);}finally{q.destroy();}}
function policy(b,i,style){
 const s=b.sides[i];if(!s.requestState)return null;const l=menu(b,i);if(l.length===1)return l[0];
 if(s.requestState==='move'){const choice=rankPairs(b,s,style).find(r=>l.includes(r.choice));if(choice)return choice.choice;}
 const c=ruleCmd(b,i,l,privateWorldBoard(b));if(!l.includes(c))throw Error('illegal fallback');return c;
}
function rollout(root,cmd,answer,seed,style,phaseLimit=40,seat=0){
 const b=owner.clone(root);try{
  b.prng=new sim.PRNG([5381,seed,1717,(seed*601)%65536]);step(b,seat?[answer,cmd]:[cmd,answer]);let n=1;
  while(!b.ended&&n<phaseLimit){const next=[policy(b,0,seat?style:'heuristic'),policy(b,1,seat?'heuristic':style)];step(b,next);n++;}
  if(!b.ended)return null;return b.winner===b.sides[seat].name?1:b.winner===b.sides[1-seat].name?0:.5;
 }finally{b.destroy();}
}
function findRoot(b,legal,mid){
 const live=b.p1.active.findIndex(m=>m&&!m.fainted&&m.hp>0);if(live<0)return null;
 const i=b.p1.activeRequest.active[live].moves.findIndex(m=>m.id===mid)+1;
 const options=legal.filter(c=>new RegExp('^move '+i+'(?: 1|)?, pass$').test(c));return options[0]||null;
}
function utility(values){const ok=values.filter(Number.isFinite);return [ok.reduce((s,x)=>s+x,0),ok.length,values.length];}
function evaluate(row){
 const roots=row.scenarios.map((_,i)=>instantiate(row,i)),out={id:row.id,why:row.why};
 try{
  const menus=roots.map(b=>menu(b,0).sort());if(JSON.stringify(menus[0])!==JSON.stringify(menus[1]))return {...out,reason:'incomparable own menus',menus};
  const cmds=menus[0];if(cmds.length<2||cmds.length>40)return {...out,reason:'untractable menu',legal:cmds.length};
  const shortlist=row.replacement?[]:row.roots.map(mid=>findRoot(roots[0],cmds,mid)).filter(Boolean);
  const anchor=shortlist[0]||cmds[0],cells=[];
  for(const [stage,se] of Object.entries(seeds))for(const [w,b] of roots.entries())for(const style of styles){
   const reply=policy(b,1,style);for(const seed of se){const vals=cmds.map(c=>rollout(b,c,reply,seed,style));cells.push({stage,w,style,seed,reply,vals});}
  }
  const summary=cmds.map((cmd,i)=>({cmd,nominate:utility(cells.filter(x=>x.stage==='nominate').map(x=>x.vals[i])),check:utility(cells.filter(x=>x.stage==='check').map(x=>x.vals[i]))}));
  const sort=(x,y)=>y.nominate[0]-x.nominate[0]||x.cmd.localeCompare(y.cmd);
  const best=summary.filter(r=>r.nominate[1]===r.nominate[2]).sort(sort)[0],base=summary.find(r=>r.cmd===anchor),check=cells.filter(c=>c.stage==='check');
  const i=cmds.indexOf(anchor),dominatedBy=cmds.filter((_,j)=>check.every(r=>Number.isFinite(r.vals[i])&&Number.isFinite(r.vals[j])&&r.vals[j]>=r.vals[i])&&check.some(r=>r.vals[j]>r.vals[i]));
  let racer=null;if(shortlist.length>=2){const b=roots[0],input={ledger:row.ledger,scenarios:row.scenarios,candidates:shortlist.map(c=>actions(b.p1,c,privateWorldBoard(b)))},start=performance.now();
    const x=race.runPolicy(input,'terminal-race',()=>{},{maxChoose:480,softMs:3000,remainingMsAtDispatch:3000});racer={ms:performance.now()-start,complete:!!x.complete,reason:x.reason,native:x.nodes??null,selected:shortlist[x.racing?.winner||0],records:x.racing?.records??[],actualAnchorIsFrozenActor:false};}
  return {...out,legal:cmds.length,replacementRule:row.replacement?roots.map(b=>ruleCmd(b,0,cmds,privateWorldBoard(b))):null,rootChoices:cmds.map(c=>[c,c.split(', ').map(s=>s.startsWith('switch ')?roots[0].p1.pokemon[+s.split(' ')[1]-1].species.id:s)]),anchor,shortlist,fullMenu:summary,bestTrainingCmd:best?.cmd,anchorCheck:base.check,bestTrainingCheck:best?.check,dominatedBy,racer,cells};
 }finally{roots.forEach(b=>b.destroy());}
}
if(require.main===module){const out=[];for(const r of cases()){try{out.push(evaluate(r));}catch(e){out.push({id:r.id,failure:e.stack});}}
 const file=process.argv[2];if(!file)throw Error('new JSON output required');fs.writeFileSync(file,JSON.stringify(out,null,2)+'\n',{flag:'wx'});console.log(out.map(r=>[r.id,r.failure?.split('\n')[0]||r.reason||null,r.legal,r.anchorCheck,r.bestTrainingCheck,r.racer?.selected]));}
module.exports={evaluate,rollout,policy,menu,utility};
