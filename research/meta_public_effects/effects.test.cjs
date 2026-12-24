'use strict';
const test=require('node:test'),C=require('./controls.cjs');
for(const seat of [0,1]){
 for(const ability of ['protean','libero'])test(`${ability} actual native damage, spent flag and reentry seat ${seat}`,()=>C.typeControl(seat,ability));
 for(const [name,args] of [['native trap',[false,false,false]],['Binding Band',[true,false,false]],['Ghost switch immunity',[false,true,false]],['Shed Shell',[false,false,true]]])test(`${name} native residual/menu/reentry seat ${seat}`,()=>C.bindingControl(seat,...args));
 for(const seed of [[17,29,76,4],[17,29,77,4]])test(`native natural expiry seed ${seed.join('-')} seat ${seat}`,()=>C.expiryControl(seat,seed));
 test(`Protean Ghost typing with binding native trap immunity seat ${seat}`,()=>C.combinedControl(seat));
 test(`identical public Magic Guard prefixes retain both hidden item effects seat ${seat}`,()=>C.unknownControl(seat));
}
test('8 archived public witnesses canonical direct/detached parity and actual native consequences',()=>C.archives());
test('negative source/type/duration/provenance controls',()=>C.negativeControls());
