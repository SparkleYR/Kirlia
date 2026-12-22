'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {targetMatch,controlledReply}=require('../../tools/audit_targeted_replies.cjs');
test('joint opening requires both moves and correct Helpful Hand partner',()=>{
 const a={actor:'regidrago',move:'dragonenergy'},b={actor:'farigiraf',move:'helpinghand',target:'regidrago'};
 assert.equal(targetMatch('opening-scarf',[a]),false);
 assert.equal(targetMatch('opening-scarf',[b]),false);
 assert.equal(targetMatch('opening-scarf',[a,b]),true);
 assert.equal(targetMatch('opening-scarf',[a,{...b,target:'salamence'}]),false);
});
test('ground targeted Mega action is distinct from joint counterfactual',()=>{
 const hit={actor:'tyranitar',move:'highhorsepower',target:'heatran',target_side:'foe',mega:true};
 assert.equal(targetMatch('sand-tr-coverage',[hit]),true);
 assert.equal(controlledReply('sand-tr-coverage',[hit]),false);
 assert.equal(targetMatch('sand-tr-coverage',[{...hit,mega:false}]),false);
 assert.equal(controlledReply('sand-tr-coverage',[hit,{actor:'farigiraf',move:'protect'}]),true);
});
