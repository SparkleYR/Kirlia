'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{dex}=require('../../tools/strategy_eval.cjs'),{reserveSupport,compactText}=require('./support.cjs');
const R=['Garchomp','Rotom-Wash','Dondozo','Tatsugiri-Droopy','Incineroar','Salamence'],id=s=>dex.species.get(s).id;
function initial(seat=0,roster=R){const foe='p'+(2-seat);return {foe,prefix:['|clearpoke',...roster.map(s=>'|poke|'+foe+'|'+s+', L50|'),'|teampreview|4']};}
function show(seat=0,roster=R){const {foe,prefix}=initial(seat,roster);const sw=(slot,s,n=s)=>'|switch|'+foe+slot+': '+n+'|'+s+', L50|100/100';return {prefix:[...prefix,'|teamsize|'+foe+'|4','|start'],foe,sw};}
function ask(seat,lines){return reserveSupport({dex,publicLines:lines,seat});}
for(const seat of [0,1]){
 test('seat '+seat+': preview, two shown, three shown, four confirmed and repeated appearances',()=>{const {foe,prefix,sw}=show(seat);
 const pre=ask(seat,initial(seat).prefix);assert.equal(pre.possibilities,15);assert.equal(pre.missing,4);
 const lines=[...prefix,sw('a','Dondozo'),sw('b','Tatsugiri-Droopy'),'|-activate|'+foe+'b: Tatsugiri-Droopy|ability: Commander|'+foe+'a: Dondozo','|turn|1'];
 const a=ask(seat,lines);assert.deepEqual(a.confirmed,['dondozo','tatsugiridroopy']);assert.equal(a.possibilities,6);assert.ok(a.possible.every(v=>v.length===2&&!v.includes('dondozo')));
 for(const x of [R.slice(0,2),['Incineroar','Salamence']])assert(a.possible.some(v=>v.join('|')===x.map(id).join('|')));
 assert.match(compactText(a),/6 mechanically possible pairs/);
 // Both Commander participants are brought members, even fainted or swallowed.
 lines.push('|faint|'+foe+'a: Dondozo','|faint|'+foe+'b: Tatsugiri-Droopy');
 assert.deepEqual(ask(seat,lines),a);
 // Simultaneous mandatory replacement only reveals members when the public
 // switch/drag event arrives. Intermediate prefix has exactly three seen.
 lines.push(sw('a','Garchomp'));
 const b=ask(seat,lines);assert.equal(b.possibilities,3);assert.equal(b.missing,1);assert.ok(b.confirmed.includes('dondozo'));
 lines.push('|detailschange|'+foe+'a: Garchomp|Garchomp-Mega-Z, L50','|-mega|'+foe+'a: Garchomp|Garchomp|Garchompite Z');
 assert.deepEqual(ask(seat,lines),b);
 lines.push(sw('b','Rotom-Wash'));
 const c=ask(seat,lines);assert.deepEqual(c.confirmed,R.slice(0,4).map(id));assert.equal(c.missing,0);assert.deepEqual(c.possible,[[]]);assert.equal(c.status,'complete');
 lines.push(sw('a','Dondozo'));assert.equal(ask(seat,lines).status,'complete');
 lines.push('|swap|'+foe+'b: Rotom-Wash|0','|faint|'+foe+'a: Rotom-Wash');
 assert.equal(ask(seat,lines).status,'complete');
 lines.push('|tie');assert.deepEqual(ask(seat,lines),c);
 });
 test('seat '+seat+': true form changes do not count a duplicate; wrong Mega variation or appliance fail closed',()=>{const {foe,prefix,sw}=show(seat);
 const x=[...prefix,sw('a','Garchomp'),sw('b','Tatsugiri-Droopy'),'|detailschange|'+foe+'b: Tatsugiri-Droopy|Tatsugiri-Droopy-Mega, L50'];
 assert.equal(ask(seat,x).possibilities,6);
 const y=[...x.slice(0,-1),'|detailschange|'+foe+'b: Tatsugiri-Droopy|Tatsugiri-Stretchy-Mega, L50'];assert.equal(ask(seat,y).status,'unknown');
 assert.equal(ask(seat,[...prefix,sw('a','Rotom-Heat')]).status,'unknown');
 // Form changing moves aren't new team members. Transform copies another
 // identity temporarily; don't infer that the copied target was brought.
 const p=show(seat,[...R.slice(0,5),'Ditto']);const b=[...p.prefix,p.sw('a','Ditto'),p.sw('b','Garchomp'),'|-transform|'+p.foe+'a: Ditto|p1a: Salamence'];
 assert.deepEqual(ask(seat,b).confirmed,['garchomp','ditto']);
 });
 test('seat '+seat+': invalid duplicate/ambiguous/unknown public identity yields no false possibilities',()=>{const p=show(seat),{foe,prefix,sw}=p;
 const bad=[
  initial(seat,R.slice(0,5)).prefix,
  initial(seat,[...R.slice(0,5),'Garchomp-Mega-Z']).prefix,
  initial(seat,[...R.slice(0,5),'Rotom-Heat']).prefix,
  initial(seat,[...R.slice(0,5),'Garchomp *']).prefix,
  initial(seat,[...R.slice(0,5),'Tatsu']).prefix,
  [...prefix,'|switch|'+foe+'a: Garchomp|My nickname, L50|100/100'],
  [...prefix,sw('a','Garchomp','Same'),sw('b','Rotom-Wash','Same')],
  [...prefix,sw('a','Garchomp'),sw('b','Garchomp')],
  [...prefix,sw('a','Garchomp-Mega-Z')],
  [...prefix,sw('a','Garchomp'),'|faint|'+foe+'a: Different nickname'],
  [...prefix,sw('a','Garchomp'),'|replace|'+foe+'a: Garchomp|Rotom-Wash, L50|100/100'],
  [...prefix,'|teamsize|'+foe+'|6'],
  [...prefix,sw('a','Garchomp'),sw('b','Rotom-Wash'),sw('a','Dondozo'),sw('b','Tatsugiri-Droopy'),sw('a','Incineroar')],
  [...prefix,'|split|'+foe],
  [...prefix,'|request|{}']
 ];
 for(const lines of bad){const r=ask(seat,lines);assert.equal(r.status,'unknown',JSON.stringify(lines));assert.equal(r.possibilities,null);assert.deepEqual(r.possible,[]);}
 const q=show(seat,[...R.slice(0,5),'Zoroark']);assert.equal(ask(seat,q.prefix).possibilities,15);assert.equal(ask(seat,[...q.prefix,q.sw('a','Garchomp')]).status,'unknown');
 // A known species in native details remains authoritative even with an
 // ordinary nickname. It never becomes an inference from alias text.
 assert.deepEqual(ask(seat,[...prefix,sw('a','Rotom-Wash','Any nickname')]).confirmed,['rotomwash']);
 });
}
