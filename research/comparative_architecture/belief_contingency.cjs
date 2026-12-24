'use strict';
// Pure mathematical control. No Pokemon simulator, external engine, model,
// hidden battle records, or outcome data. Values in toy fixture are invented to
// demonstrate information-set strategy fusion, NOT estimated Pokémon wins.
const EPS=1e-10;
function checkProbability(x,what){
 if(!Number.isFinite(x)||x<0||x>1)throw Error('invalid probability: '+what);
 return x;
}
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const menu=n=>Object.keys(n.actions??{}).sort();
function validate(graph){
 for(const [key,n] of Object.entries(graph)){
  if(typeof n.observation!=='string')throw Error('missing observation: '+key);
  if(Object.hasOwn(n,'value')){
   checkProbability(n.value,key);if(menu(n).length)throw Error('terminal has actions');continue;
  }
  const mm=menu(n);if(!mm.length)throw Error('empty visible request menu');
  if(Object.hasOwn(n,'cutoff'))checkProbability(n.cutoff,key);
  for(const a of mm){
   const t=n.actions[a];if(!Array.isArray(t)||!t.length)throw Error('empty transition');
   if(Math.abs(sum(t.map(x=>checkProbability(x.p,key+'/'+a)))-1)>EPS)throw Error('transition mass != 1');
   for(const x of t)if(!graph[x.next])throw Error('unknown target state');
  }
 }
}
function merge(rows,total){
 const s=new Map();
 for(const r of rows)if(r.mass>0)s.set(r.state,(s.get(r.state)||0)+r.mass/total);
 return [...s].sort(([a],[b])=>a.localeCompare(b)).map(([state,mass])=>({state,mass}));
}
function groupByObservation(graph,rows){
 const g=new Map();
 for(const q of rows){const o=graph[q.state].observation;a(g,o,q);}
 return g;
}
function a(map,key,val){const row=map.get(key)||[];row.push(val);map.set(key,row);}
function assertInfoSet(graph,particles){
 const first=graph[particles[0].state],firstMenu=menu(first).join('|'),terminal=Object.hasOwn(first,'value');
 for(const q of particles){
  const n=graph[q.state];
  // Same observation history with different own legal request or observed
  // end state is an invalid information-set abstraction, not license to choose
  // on hidden state. A native adapter must include the own visible menu.
  if(n.observation!==first.observation||menu(n).join('|')!==firstMenu||Object.hasOwn(n,'value')!==terminal)throw Error('public observation insufficient: menu/end differs');
 }
 return {actions:menu(first),terminal};
}
function solveKnown(graph,particles,depth,history,stats,rootAll=false){
 stats.infoSets++;
 const {actions,terminal}=assertInfoSet(graph,particles);
 if(terminal)return {value:sum(particles.map(q=>q.mass*graph[q.state].value)),policy:{terminal:true}};
 if(depth===0){
  if(particles.some(q=>!Object.hasOwn(graph[q.state],'cutoff')))throw Error('finite horizon requires explicit bounded cutoff');
  return {value:sum(particles.map(q=>q.mass*graph[q.state].cutoff)),policy:{cutoff:true}};
 }
 const results=[];
 for(const action of actions){
  // All worlds in this information set use exactly one SAME action. Hidden
  // transition state and opponent latent actions never enter the policy key.
  const next=[];
  for(const q of particles)for(const p of graph[q.state].actions[action]){
   stats.transitions++;
   if(p.p>0)next.push({state:p.next,mass:q.mass*p.p});
  }
  const children=[];let value=0;
  for(const [observation,rows] of groupByObservation(graph,next)){
   const probability=sum(rows.map(q=>q.mass));
   const h=[...history,action,observation];
   const s=solveKnown(graph,merge(rows,probability),depth-1,h,stats);
   children.push({observation,probabilityConditionalKnown:probability,value:s.value,policy:s.policy});
   value+=probability*s.value;
  }
  results.push({action,value,policy:{observationHistory:history,action,children}});
 }
 results.sort((x,y)=>y.value-x.value||x.action.localeCompare(y.action));
 return {value:results[0].value,policy:results[0].policy,...(rootAll?{choices:results}:{})};
}
function solve(graph,initial,unknownMass=0,depth=6){
 validate(graph);checkProbability(unknownMass,'unknown support');
 const total=sum(initial.map(q=>checkProbability(q.weight,'initial weight')));
 if(Math.abs(total+unknownMass-1)>EPS)throw Error('known + unknown probability mass must equal one');
 for(const q of initial)if(!graph[q.state])throw Error('unknown initial state');
 if(!Number.isInteger(depth)||depth<1)throw Error('invalid depth');
 if(total===0)return {unknownMass,abstain:true,certifiedAction:null,lower:0,upper:1};
 const particles=merge(initial.map(q=>({state:q.state,mass:q.weight})),total);
 const stats={infoSets:0,transitions:0},history=[graph[particles[0].state].observation];
 const known=solveKnown(graph,particles,depth,history,stats,true);
 if(!known.choices)throw Error('opening already terminal');
 const choices=known.choices.map(q=>({action:q.action,conditionalKnown:q.value,lower:total*q.value,upper:total*q.value+unknownMass,policy:q.policy}));
 // Unknown support is not a made-up world. Worst/best [0,1] bounds remain
 // admissible for any chosen policy even if unknown could emit same observation.
 // Conditional-known branch probabilities cannot update unknown posterior.
 const first=choices[0],runner=choices.slice(1),certified=runner.every(y=>first.lower>y.upper+EPS);
 return {unknownMass,bestLowerAction:first.action,certifiedAction:certified?first.action:null,abstain:!certified,choices,stats};
}
function fusedRoot(graph,initial,depth=6){
 validate(graph);const total=sum(initial.map(q=>q.weight));if(total<=0)throw Error('empty known support');
 const particles=merge(initial.map(q=>({state:q.state,mass:q.weight})),total);
 assertInfoSet(graph,particles);
 const actions=menu(graph[particles[0].state]),stats={infoSets:0,transitions:0};
 const values=actions.map(action=>{
  let v=0;
  for(const q of particles){
   for(const t of graph[q.state].actions[action]){
    // Deliberately invalid diagnostic: separate latent root or chance branch
    // can choose its own next action even if the public observation is same.
    const h=[graph[q.state].observation,action,graph[t.next].observation];
    const s=solveKnown(graph,[{state:t.next,mass:1}],depth-1,h,stats);
    v+=q.mass*t.p*s.value;
   }
  }
  return {action,value:v};
 });
 values.sort((a,b)=>b.value-a.value||a.action.localeCompare(b.action));
 return {action:values[0].action,values,stats,invalidOptimistic:true};
}
// Exact row-player security solution for 2x2 finite zero-sum simultaneous
// matrix. Pure minimax gives an overly conservative result in matching pennies;
// the opponent is not allowed to see today's sampled action before choosing.
function matrix2(matrix){
 const [[a,b],[c,d]]=matrix;
 for(const q of [a,b,c,d])checkProbability(q,'matrix toy payoff');
 const den=a-b-c+d,cross=den===0?null:(d-c)/den;
 const mix=[0,1,...(cross!==null&&cross>0&&cross<1?[cross]:[])];
 const rows=mix.map(p=>({pFirst:p,security:Math.min(p*a+(1-p)*c,p*b+(1-p)*d)})).sort((a,b)=>b.security-a.security);
 return {...rows[0],pureSecurity:Math.max(Math.min(a,b),Math.min(c,d))};
}
function toy({reveal=.75}={}){
 checkProbability(reveal,'toy reveal rate');
 const graph={};
 const term=(key,value)=>{graph[key]={observation:'battle-end',value};return key;};
 term('winFast',1);term('winSlow',1);term('loss',0);term('safe',.6);term('costlyWin',.8);
 for(const w of ['fast','slow']){
  const correct=w==='fast'?'guardFast':'strikeSlow',wrong=w==='fast'?'strikeSlow':'guardFast';
  const own={observation:'initial preview',actions:{
   pressure:[{p:1,next:w+'-hidden'}],
   probe:[{p:reveal,next:w+'-shown'},{p:1-reveal,next:w+'-inconclusive'}],
   withdraw:[{p:1,next:'safe'}],
  }};
  graph[w+'-root']=own;
  const hidden={observation:'no distinguishing reveal',actions:{[correct]:[{p:1,next:w==='fast'?'winFast':'winSlow'}],[wrong]:[{p:1,next:'loss'}]}};
  graph[w+'-hidden']=hidden;
  const choices={[correct]:[{p:1,next:'costlyWin'}],[wrong]:[{p:1,next:'loss'}]};
  graph[w+'-shown']={observation:'public speed/item evidence='+w,actions:choices};
  graph[w+'-inconclusive']={observation:'probe inconclusive',actions:choices};
 }
 return graph;
}
if(require.main===module){
 const g=toy(),known=[{state:'fast-root',weight:.5},{state:'slow-root',weight:.5}];
 const s=solve(g,known,0,2),f=fusedRoot(g,known,2),u=solve(g,known.map(x=>({...x,weight:.4})),.2,2);
 console.log(JSON.stringify({label:'synthetic mathematical control; not Pokemon probabilities',nonanticipative:s,fusionInvalid:f,unknownMassControl:u,simultaneousMatrix:matrix2([[1,0],[0,1]])},null,2));
}
module.exports={solve,fusedRoot,matrix2,toy};
