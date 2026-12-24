'use strict';
// Evidence artifact consistency only; native audit and Fire Boost controls separate.
const test=require('node:test'),assert=require('node:assert/strict');
const q=require('./results.json'),f=require('./flashfire-projection.json');
test('frozen authoritative comparison and native migration evidence',()=>{
 assert.equal(q.rows.length,2);assert.equal(q.catalogFactsCompared,99);assert.deepEqual(q.changedFacts,[]);assert.deepEqual(q.propertyMismatches,[]);
 for(const x of q.rows){
  const l=x.legality;assert.equal(l.officialHeldItems,178);assert.equal(l.nativeAllowedHeldItems,178);assert.deepEqual(l.itemsMissing,[]);assert.deepEqual(l.itemsExtra,[]);
  assert.equal(l.officialRosterRows,288);assert.equal(l.mappedLegalRows,288);assert.equal(l.uniqueNativeMappedIds,288);assert.equal(l.officialDexNumbers,254);
  assert.ok(l.extraVariantEquivalence.every(r=>r.equivalentMapped.length));
  assert.ok(l.extraBattleOnlyRegistrationAttempts.every(r=>r.attempts.every(a=>!a.legal)));
  assert.equal(l.learnedMoves.length,34);assert.ok(l.learnedMoves.every(r=>r.legal));assert.equal(l.forbiddenMoves.length,5);assert.ok(l.forbiddenMoves.every(r=>r.illegal));
  assert.equal(l.acceptedPriorRegistrations,1824);assert.equal(x.witness.total,491);assert.equal(x.witness.valid,491);
  const m=x.mechanics;assert.deepEqual([m.moveData.rockslide.accuracy,m.moveData.rockslide.flinch],[95,20]);
  assert.equal(m.pp.wish.actual,8);assert.equal(m.pp.strengthsap.actual,8);assert.equal(m.timer.native.maxPerTurn,55);
  assert.equal(m.mechanics.flashFireMega.activeAfter,true);assert.equal(m.mechanics.flashFireMega.waterHitDefenseStage,2);
  assert.equal(m.mechanics.specialOrder.spaAfter,1);assert.equal(m.mechanics.toxicBoost.poisonedPhysical,2);
  assert.ok(m.mechanics.stalwartNative.after<m.mechanics.stalwartNative.before);
  assert.equal(m.mechanics.stalwartNative.subAfter,m.mechanics.stalwartNative.subBefore);
  assert.ok(m.mechanics.itemRequests.vestProtectDisabled&&m.mechanics.itemRequests.choiceOtherMoveDisabled);
 }
 assert.equal(f.nativeBoostRetained,true);assert.equal(f.snapshotFromPublicLedgerBoost,false);
 assert.equal(f.snapshotEvenWithCanonicalObservedKeyBoost,false);assert.deepEqual([f.nativeNoncriticalHighRoll,f.snapshotNoncriticalHighRoll],[150,100]);
});
