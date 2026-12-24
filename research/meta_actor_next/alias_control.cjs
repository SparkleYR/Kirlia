'use strict';
// Narrow native witness only. Never extrapolate alias equivalence to other
// empty slots, move categories, RNG histories or native engines.
const assert=require('node:assert/strict'),A=require('../../tools/offline_arena.cjs'),U=require('../meta_ui_next/runtime.cjs'),{setup,full,primer,host,fish,m,move,choose,slots}=require('../native_migration/diagnostic.cjs');
const salamence=m('Salamence','Intimidate','Modest',['Draco Meteor','Protect'],'Salamencite');
function run(owner,publicLines,seat,target){
 const teams=[full(salamence,primer),full(host,fish)];if(seat)teams.reverse();const b=setup(owner,teams,[871,14,1983,9821]),foe=1-seat;
 try{const p=b.sides[foe].active[1];assert.ok(p.volatiles.commanding);const before=b.sides[foe].active[0].hp,ph=p.hp,cmd=[];
 cmd[seat]=move(b,seat,0,'Draco Meteor',target)+', '+move(b,seat,1,'Moonblast',target);cmd[foe]=move(b,foe,0,'Body Press',1)+', pass';
 for(let i=0;i<2;i++)assert.ok(owner.legal(b,i).includes(cmd[i]));choose(b,cmd);
 const logs=publicLines(b);return {native:owner.runtime.revision,seat,target,cmd,hostLoss:before-b.sides[foe].active[0].hp,fishLoss:ph-p.hp,board:slots(b),moves:logs.filter(l=>l.startsWith('|move|')&&(/Draco Meteor|Moonblast/.test(l))),publicDigest:require('node:crypto').createHash('sha256').update(JSON.stringify(logs)).digest('hex')};
 }finally{b.destroy();}
}
const rows=[];
for(const {owner,publicLines} of [{owner:A.runtime(),publicLines:A.publicLines},{owner:U.runtime(),publicLines:U.publicLines}])for(const seat of [0,1]){
 const a=run(owner,publicLines,seat,1),b=run(owner,publicLines,seat,2);assert.equal(a.fishLoss,0);assert.equal(b.fishLoss,0);
 rows.push({native:a.native,seat,explicit:a,rawAlias:b,sameHostDamage:a.hostLoss===b.hostLoss,samePublicLog:a.publicDigest===b.publicDigest,sameBoard:JSON.stringify(a.board)===JSON.stringify(b.board)});
}
console.log(JSON.stringify({scope:'same-seed narrow raw Commander alias witness; actor always retains exact legal raw command, no global normalization',rows},null,2));
