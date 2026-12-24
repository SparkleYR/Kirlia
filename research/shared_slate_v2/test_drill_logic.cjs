'use strict';
// Execute the actual self-contained HTML's emitted JS with a minimal in-memory DOM.
// This is an interaction-logic/no-network test, NOT a real browser rendering test.
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
function check(file){
 const html=fs.readFileSync(file,'utf8'),data=/<script type="application\/json" id="corpus">([\s\S]*?)<\/script>/.exec(html)?.[1],script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];assert(data&&script.length===1&&html.includes("connect-src 'none'"));
 class El{constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.hidden=false;this.selectedIndex=0;this.attrs={};}setAttribute(k,v){this.attrs[k]=v;}add(v){this.children.push(v);}append(...a){this.children.push(...a);}replaceChildren(...a){this.children=a;}querySelectorAll(q){return this.children.filter(x=>x.tag===q);}inner(){return [this.textContent,...this.children.map(x=>x.inner?.()??x.textContent)].join(' ');}}
 const d=JSON.parse(data),ids=Object.fromEntries(['corpus','pick','next','meta','position','detail','choices','result','warn'].map(k=>[k,new El(k)]));ids.corpus.textContent=data;
 const tag=new El('div');const API={document:{querySelector:s=>s==='.tag'?tag:ids[s.slice(1)],createElement:t=>new El(t)},Option:class{constructor(txt,v){this.textContent=txt;this.value=v;}}};
 vm.runInNewContext(script[0][1],API,{timeout:1500});
 let n=0;for(const [i,c] of d.cards.entries()){
  assert.ok(c.source.startsWith('synthetic diagnostic')||c.source.startsWith('TRAINING DEMONSTRATION:'));ids.pick.onchange({target:{value:i}});assert.equal(ids.result.hidden,true);
  assert.equal(ids.choices.children.length,c.options.length);assert.equal(ids.detail.children.length,2);
  for(const [j,o] of c.options.entries()){ids.choices.children[j].onclick();assert.equal(ids.result.hidden,false);const txt=ids.result.inner();
   assert.ok(txt.includes(o.id===c.confirmed?'You found':o.id===c.incumbent?'You picked':'not independently compared'));assert.ok(txt.includes('Scenario 1:')&&txt.includes('Scenario 2:'));n++;}
  ids.next.onclick();assert.equal(ids.pick.selectedIndex,(i+1)%d.cards.length);
 }
 return {tested_actual_embedded_javascript:true,deck:d.deck,cards:d.cards.length,tested_choice_clicks:n,every_navigation:true,network_api_supplied:false};
}
if(require.main===module)console.log(JSON.stringify(check(process.argv[2])));module.exports={check};
