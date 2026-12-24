'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),{newExclusions,walk,six,selectDyads}=require('./audit.cjs');
test('base-family disjointness merges regional/form identities conservatively',()=>{
 const a=['Garchomp','Raichu-Alola','Goodra-Hisui','Floette-Eternal','Froslass','Rillaboom'];
 const b=['Rillaboom','Garchomp','Raichu','Goodra','Floette','Froslass'];
 assert.equal(six(a),six(b));assert.equal(six([...a.slice(0,5),'Garchomp-Mega-Z']),null);
});
test('metadata event/account/six exclusion, never walk outcome values',()=>{
 const E=newExclusions(),event='a'.repeat(24),playerKey='b'.repeat(32);
 walk(E,{rosters:[{event,playerKey,place:1,six:'rillaboom|garchomp|heatran|incineroar|sneasler|primarina'}],winner:{event:'c'.repeat(24),playerKey:'d'.repeat(32)}});
 assert.ok(E.events.has(event)&&E.accounts.has(playerKey));assert.equal(E.baseSix.size,1);assert.ok(!E.events.has('c'.repeat(24)));
});
test('dyad assignment never splits duplicate event or participant across clusters',()=>{
 const r=(event,playerKey,six)=>({event,playerKey,six,exactSheetSha256:playerKey+six});
 const a=[r('a','p','s1'),r('a','q','s2')],b=[r('b','p','s3'),r('b','r','s4')],c=[r('c','t','s5'),r('c','u','s6')];
 const pairs=selectDyads([{event:'b',accepted:b},{event:'a',accepted:a},{event:'c',accepted:c}]);
 assert.deepEqual(pairs.map(x=>x.event),['a','c']);
});
test('frozen report excludes both already consumed actual events, no reserved real dyad',()=>{
 const a=require('./audit.json');
 assert.equal(a.prospective.eligibleCompletedEventUpperBound,0);
 assert.equal(a.archivalFitOnly.maximumNamedScreenSameEventDyads,0);
 assert.equal(a.archivalFitOnly.realFitPilotShortfall,2);
 assert.equal(a.archivalFitOnly.fullDesignMissingGroupsEvenIfArchiveUsed,30);
 assert.deepEqual(a.archivalFitOnly.events.map(e=>e.alreadyConsumedEvidence.selectedOldRegistrations[0].id),['progress-6','progress-2']);
 for(const e of a.archivalFitOnly.events){assert.equal(e.rowCount,24);assert.equal(e.publicSixCount,24);assert.equal(e.topEightExamined,8);assert.ok(e.alreadyConsumedEvidence.exactStandingAndDetailsBytesMatch);assert.equal(e.accepted.length,0);assert.ok(!('nativeIllegalWitness' in e.rejectionCounts));}
});
