# Corrected public type and binding projection (offline research only)

Date: 2026-12-24. Separate candidate based on detached first T2 archive `47ae9ee70333df74f6ee289a03f5fa0e4e32f819`; no stable, live-model, weights, training labels, prior evidence or product caller edits. Tested exact corrected Champions M-D `7aa073fb2e466ad984fa24619312f87e42543a46`. The public baseline's earlier direct/detached comparison (99/128 full exact) remains unchanged. This fixes two classes of actual snapshot deficiencies, not a strategic-strength or full T2 qualification result.

## Native reference

The exact upstream source links below are the reference implementation for these mechanical controls, not independent console measurement:

- [Protean and Libero](https://github.com/smogon/pokemon-showdown/blob/7aa073fb2e466ad984fa24619312f87e42543a46/data/abilities.ts): successful `onPrepareHit` type change sets both the current type and `effectState.protean` / `effectState.libero`; subsequent moves during the same entry must not change type again. An ability reveal without activation is not consumption proof.
- [Typing and ability state](https://github.com/smogon/pokemon-showdown/blob/7aa073fb2e466ad984fa24619312f87e42543a46/sim/pokemon.ts), [Champions clearVolatile](https://github.com/smogon/pokemon-showdown/blob/7aa073fb2e466ad984fa24619312f87e42543a46/data/mods/champions/scripts.ts), [native switch-in state initialization](https://github.com/smogon/pokemon-showdown/blob/7aa073fb2e466ad984fa24619312f87e42543a46/sim/battle-actions.ts): type is a primary field, not a `typechange` volatile; switching resets native base form typing and ability state. Mega's permanent same-family form change resets native species type/ability state. Other form changes or ability exchanges remain unqualified.
- [Binding condition](https://github.com/smogon/pokemon-showdown/blob/7aa073fb2e466ad984fa24619312f87e42543a46/data/conditions.ts): native `partiallytrapped` duration is `random(5,7)`, i.e. 5 or 6; Grip Claw would make it 8 but is `Past`/not available in the pinned Champions data ([item rules](https://github.com/smogon/pokemon-showdown/blob/7aa073fb2e466ad984fa24619312f87e42543a46/data/mods/champions/items.ts)). Binding Band is legal and sets fixed activation-time divisor 6 vs 8. The actual condition stores the source Pokémon, source move, remaining duration and bound divisor; each running residual deals floor(baseMaxHP/divisor). End and source departure are native condition behavior. Ghost immunity and Shed Shell can allow switching while residual binding is still active.
- [Turn residual and trapping refresh](https://github.com/smogon/pokemon-showdown/blob/7aa073fb2e466ad984fa24619312f87e42543a46/sim/battle.ts): decrement before residual callback/expiry; recompute TrapPokemon/onMaybeTrapPokemon for current types and conditions. [HP display](https://github.com/smogon/pokemon-showdown/blob/7aa073fb2e466ad984fa24619312f87e42543a46/sim/pokemon.ts) is **floor** percentage (positive minimum1, special 20/50 colors), not SV's ceiling percentage. The historic `362d3972f02ecc7a1cf69de7d4415e37754202df` shared Protean and partiallytrapped callback bodies were compared unchanged; old snapshot projection omitted these effects, and this helper refuses that old runtime even if mislabelled. No previous result is revised.

## Mechanism and integration contract

`public-effects.cjs` is a deliberately separate wrapper. Actual source pin is verified from the loaded module and its unmodified simulator/data/lib/format sources, not a caller's arbitrary string. `evidence(owner,{publicLines,seat,ownRegistration})` requires a complete spectator-only prefix with one start, uninterrupted turn/upkeep chronology and an ordinary move-turn boundary, plus only the focal own six. No native Battle/Side, opponent registration, seed, true hidden duration, future events or action/outcome labels are accepted. The exact current-entry explicit `typechange` event with native Protean/Libero source proves type and consumption; unqualified type mutation/addition, Transform, identity/ability lifecycle changes or contradictory evidence fail closed. Source item proof may come from own initial registration or explicit visible held-item event. An unknown opposing item remains unknown. Opponent absolute hidden stats are never input.

Fire Spin's explicit source-linked activation is tracked across the current recipient entry; residual compatibility can narrow divisor support by enumerating every legal level-50 Champions max-HP point value and all HP compatible with the public percentage display. This does **not** infer a particular hidden build. An unknown divisor stays `{6,8}` unless constrained, and item suppression can prevent asserting Binding Band's effect simply from its name. The duration support is `{4,5}` at the first following ordinary turn, then decrements, narrows only when shorter endpoint has publicly failed to expire, and disappears on visible end/recipient departure. Unproved source departure/reentry, impossible residual or missing activation/time evidence abstains. Scope is Fire Spin (other same-condition moves must be separately qualified), explicit Protean/Libero and the specific native mechanics tested; not all volatiles or transformations.

```js
const E = require('./public-effects.cjs');
const p = E.evidence(owner, {publicLines: frame.publicPrefix,
  seat: frame.seat, ownRegistration: frame.ownRegistration});
// If issues.length, abstain / retain verified incumbent. Do not ignore issues.
const worlds = E.variants(p); // discrete support, NO probability weights
const canonical = E.prepare(sample.scenario, sample.ledger, p);
// for each distinct explicit assignment; no default selection if multiple
const world = E.createPosition(owner, canonical.scenario, canonical.ledger,
  p, worlds[0]); // illustrative one support world, not exact ground truth
// A policy/teacher must evaluate/gate uncertainty across all retained worlds.
```

`prepare` canonicalizes both direct and detached ledgers, carries witnessed current native type + consumed ability evidence and binding source/move/support, and rejects unverifiable legacy active markers. `createPosition` wraps previous verified Fire Boost restore (no frozen implementation edits); sets `setType`, restores the consumed flag, initializes a running condition directly, then recomputes native TrapPokemon and disabled moves/request. It does **not** rerun start hook/random duration or infer a current held item from the hypothetical world. The proof is object-backed and cannot be re-created by deserializing a fabricated ledger. Reconstruct from the exact original public prefix instead. Assignment outside support or omitted when multiple states exist is rejected. No opponent-world weights, hidden duration picks or exact full-game policy/teacher labels claimed here. The effect of uncertainty on decisions must be evaluated in a separately preregistered campaign.

## Deterministic controls and replay

`effects.test.cjs`: **22/22** tests. Machine receipt `witness.json` records pinned inputs/source hashes and results. All synthetic mechanics tests explicitly known to evaluator; exact synthetic sides/HP used to isolate damage/condition mechanics, not supplied as opponent information to public evidence.

- 4 type controls (both seats × Mega Greninja and Libero Cinderace). First Protect reveals Normal; following Ice Beam / Low Kick must retain Normal and ghost immunity. Actual native and corrected snapshot lost **0 HP** to Shadow Ball. Legacy snapshot reactivated ability and changed to Ice/Fighting, lost **81/87 HP** respectively. Actual native switch out/in reset type and ability state, and new activation on reentry was recorded.
- 8 Fire Spin controls (both seats × ordinary victim, Binding Band source, Ghost victim, Shed Shell victim). Actual next native residual and both corrected running-duration support worlds matched **25**, **33**, **20**, **25 HP** respectively (legacy 0 in each). Ordinary and Band victims cannot voluntarily switch; legacy erroneously allows it. Ghost and Shed Shell can switch despite the residual. Native source switch and public end clear normal victim's condition; recipient switch/reentry in immune cases removes it. No new binding guessed at reentry.
- 4 natural-expiry controls (both seats × separate actual duration seeds) exercise true hidden T2 durations4/5; support `[4,5]` contains both. At T5 `[1,2]`; one ends by T6, other narrows to `[1]` then ends by T7. No exact duration before public proof.
- 2 combined Ghost type via Protean Shadow Sneak + Fire Spin; native and corrected snapshots have binding but correctly offer a switch because the changed Ghost type is restored before native trapping refresh.
- 2 Magic Guard controls (each seat), source Band and no item give identical public prefixes from focal recipient perspective, with true distinct divisors6 and8 and no residual damage. Public support identical `{6,8} × {4,5}` (four states), no posterior weights or hidden item inference. Exact known own empty item can narrow divisor8; known Band without visible damage still cannot assert unsuppressed item effect from name alone.
- Original four development witness positions 97/98/113/114 from `rust-t2-actual-views.jsonl.gz` replayed exact recorded native accepted requests (no future move). Both seat perspectives tested, **8/8 canonical direct/detached state comparisons equal** and actual native type/used flag or trap state contained in public support, including actual Fire Spin duration5, support `[4,5]`, divisor8. This corrects the previously omitted opponent effects too, even where the old serialized states agreed. It does not count eight new independent strategic evaluations or upgrade the old 99/128 statistic. Binding cases remain intentionally uncertain, not exact latent-state parity.
- Negative tests reject unlabeled Reflect Type, ability mutation since consumption, missing source move/activation, impossible residual HP, absent/duplicate upkeep, incomplete midturn, forged proof, unexpected private input, old and falsely labelled runtime, out-of-support and implicit ambiguous assignment.

Reproduce from this checkout with existing built, exact pinned runtimes:

```sh
KIRLIA_7AA=/path/to/corrected-showdown KIRLIA_362D=/path/to/historic-showdown \
  node --test research/meta_public_effects/effects.test.cjs
KIRLIA_7AA=/path/to/corrected-showdown KIRLIA_362D=/path/to/historic-showdown \
  node research/meta_public_effects/witness.cjs > witness-reproduced.json
```

No complete multi-turn PP, all status/volatile equivalence, all binding moves, simultaneous hidden-effect correlations or decision-sensitive outcome evaluation is established. Existing detached T2 gate should continue declining ambiguous exact-state labels unless all support worlds are explicitly represented in its teacher protocol; no old policy ranking can establish this mechanically changed policy's strategic strength. Further fresh full native controls and exact request/action qualification needed before any product use.


Separate offline trainer integration: the product checkout retains the exact helper and original independent study receipt. The 20 synthetic controls may be rerun locally via standalone.test.cjs, which uses the product's byte-identical own raw-menu module and separate corrected runtime. The full original effects.test.cjs archival controls and witness producer also need the independent study's archived T2 source corpus, not bundled in the UI branch. The trainer's current narrow integration contract and distinct outcome/availability evidence are documented in [PUBLIC_EFFECTS.md](../meta_ui_next/PUBLIC_EFFECTS.md).
