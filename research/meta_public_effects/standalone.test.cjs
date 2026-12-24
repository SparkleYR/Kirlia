'use strict';
// Exact authored synthetic controls independently rerun in the product
// checkout using the byte-identical raw menu and independently built 7aa.
// The archival prefix and negative tests remain in the original study
// (their large disjoint research corpus is intentionally not shipped).
const test=require('node:test'),C=require('./controls.cjs');
for(const seat of [0,1]){
 for(const ability of ['protean','libero'])test(`${ability} actual native damage, spent flag and reentry seat ${seat}`,()=>C.typeControl(seat,ability));
 for(const [name,args] of [['native trap',[false,false,false]],['Binding Band',[true,false,false]],['Ghost switch immunity',[false,true,false]],['Shed Shell',[false,false,true]]])test(`${name} native residual/menu/reentry seat ${seat}`,()=>C.bindingControl(seat,...args));
 for(const seed of [[17,29,76,4],[17,29,77,4]])test(`native natural expiry seed ${seed.join('-')} seat ${seat}`,()=>C.expiryControl(seat,seed));
 test(`Protean Ghost typing with binding native trap immunity seat ${seat}`,()=>C.combinedControl(seat));
 test(`identical public Magic Guard prefixes retain both hidden item effects seat ${seat}`,()=>C.unknownControl(seat));
}
