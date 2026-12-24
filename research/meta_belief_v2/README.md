# Versioned public-order evidence (M-D offline development research)

The frozen first-order model deliberately withheld too many inferences. This version replaces **neither** that sealed file nor the stable trainer, and is not integrated into any external battle workflow.

## Root cause and native proof

On the old 119 public prefixes, the old gate looked only at the first two natural moves of a turn and allowed practically no intervening event. In repeated prior-turn pair observations, mutually exclusive first reasons were:

* 75 first actions by the same side;
* 43 intervening KO events;
* 25 non-Speed stage changes (e.g. Draco Meteor's SpA drop);
* 11 ambient terrain; 12 other field effects;
* 18 ordinary-move/priority blanket exclusion; 4 other intervening events.
* 119 current incomplete turn tails (expected, not a mechanical failure).

Zero earlier-clean-pair losses due to subsequent mutation/identity ambiguity were found. That was a risk of whole-prefix gating, not the demonstrated cause in this archive. Order2 finds 269 candidate pairs on 71/119 old diagnostic prefixes. **Candidate pair extraction is not the same as same-priority proof.** These data informed development and are not the new test.

Native source pinned at 362d3972f02ecc7a1cf69de7d4415e37754202df: `dist/sim/battle.js` `getActionSpeed` applies the move's and ability's ModifyPriority events and fractional priority; the Gen 8+ turn loop re-sorts remaining actions after each action. `dist/sim/battle-queue.js` resolves FractionalPriority during choice resolution, and `dist/sim/pokemon.js` uses Trick Room's reversed action-speed ordering. Therefore an observed ordinary A → B pair is constrained by the **pre-A selection snapshot** only if B was already pending. A Speed drop caused by A changes the next queue ranking, not the ranking that selected A.

The new implementation reconstructs consecutive opposite-seat natural move pairs, at the prefix ending immediately before the first action. It rejects slot reuse, replacement, ambiguous transformations, queue-manipulating moves/effects, uncertain item loss, unsupported speed modifiers and unverified ability identity changes. It accepts logged third-mon KOs and stage/HP/status/field modifications between the pair when the two actors remain pending and identifiable. It records subsequent snapshots independently. Both same-priority comparison and inferred speed-point constraints are candidate-dependent; if any hidden priority alternative could differ, abstain from a speed exclusion. Unknown set mass stays outside these constraints. No multiply-marginals or fabricated stat-point probabilities. Ties remain admissible.

Supported audited native priority hooks use Grassy Glide grounding (Flying, Levitate, Air Balloon, Iron Ball, gravity and logged grounding volatiles), Prankster, Triage, Gale Wings (rounded 100% HP keeps both possibilities). Fractional priority possibilities from hidden/current/original Stall, Quick Draw, Mycelium Might, Dancer, Quick Claw, Custap, lagging items are not asserted equal. Known stage, Tailwind, Trick Room, Scarf, paralysis, weather speed, Surge Surfer, Unburden verified current-entry item loss, Commander host boosts, and Magic Room/Embargo modifiers use audited native formulas. Possible weather suppressors keep weather on/off interval alternatives. Unverified/unsupported cases abstain. Speed points are shared across historical constraints; no independent point assignment per turn. A confirmed swallowed partner cannot be an acting pair member.

Eight native/boundary tests passed, including actual native Mega Garchomp-Z/Scarf against Mega Salamence, two grounded Rillaboom using +1 Grassy Glide, Electroweb between pending actions, actual Tailwind+Trick Room set then used, and Dondozo/Tatsugiri Commander. Additional boundary tests verify fractional-priority uncertainty, ties, same-bracket rejection and unequal-priority abstention, rounded HP/Gale Wings and Levitate grounding, and contradictory reveal UNKNOWN without invented sets. The directed tests instrument the native queue **only to independently compare truth**; `extract` receives no private queue or opponent registration.

## Frozen new evaluation

The new model and protocol were frozen at local commit **c45073b**, before generating and scoring the fresh campaign. Existing `research/meta_belief/belief.cjs` remains byte-identical (SHA-256 c29ceaac77af8d86231227ea9fae76f3925fed66a9ab9dea1eb38b8a08787748). Separate `research/meta_belief_v2/` preserves the earlier race reproducibility.

New panel: 8 high-placing independently chosen registrations (first two eligible distinct account/species-six per event), four events on Dec 13 and 16, no old panel account or unordered species-six, no event reused from the previous test. Train events strictly pre-Dec 10; calibration Dec 10–12; test Dec 13/16. Training purged test/cal exact joint-sheet and account matches; strict arm also purges same base-species-six. Accepted rows 337 test, 756 train/126 calibration primary, 550/92 strict. These are not independent people. Test selection and two fresh seeds/bring-order pairs/both seats committed before outcomes. No current ranked matches or historical player actions.

**64/64 complete native simulations, 290/290 sampled public prefixes independently replayed verbatim from stored commands**, 1,740 member labels. Native queue oracle snapshots are stored only in the evaluation archive: for each candidate order observation, independently locate the actual first selected move with the second truly pending and compare exact current native Speed and action priority snapshots. Rule-generated game commands never consume model outputs. Native actual SP are imputed simulated legal 32/32/2, not historical tournament stat spreads.

| Evidence/metric | Old order primary | Order2 primary | Old strict novel six | Order2 strict novel six |
|---|---:|---:|---:|---:|
| Prefixes with extracted candidate pair, /290 | 4 | **212** | 4 | **212** |
| Prefixes with actual model point/set narrowing | 0* | **163** | 0* | **153** |
| Known true member sets | 1,318 | 1,318 | 1,280 | 1,280 |
| False known true set removals | 0 | 0 | 0 | 0 |
| False true-point removals among retained known sets | 0 | 0 | 0 | 0 |
| Mean true-known feasible SP count | 33.0 | 31.87 | 33.0 | 31.93 |
| Mean set-category NLL (lower) | 2.0290 | **2.0125** | 2.0964 | **2.0815** |
| Brier (lower) | 0.8063 | **0.7958** | 0.8380 | **0.8294** |
| Nominal 90% category coverage | 91.3% | 91.3% | 94.8% | 94.6% |
| Mean predicted UNKNOWN | 39.7% | 40.7% | 43.3% | 44.2% |
| Actual unknown true set | 24.3% | 24.3% | 26.4% | 26.4% |
| Forecast median / p95 (ms) | 1.95 / 10.59 | 11.98 / 44.14 | 1.45 / 5.11 | 7.48 / 23.99 |

*Old score does not instrument candidate narrowing directly; known-true feasible point counts stayed 33 and known sets were not removed, but low-weight incorrect candidates could change (old NLL moved slightly versus reveal+team). Do not claim exact total old narrowing count.*

Across the same 698 candidate-pair observations in either arm:
* **698/698 pending actor and native Speed/priority snapshots matched**; 696/698 actual equal-priority pairs, 696 true-candidate comparisons certified, 2 unequal bracket;
* zero true simulated SP eliminated by a pair, zero snapshot mismatch;
* paired NLL improved for all four event clusters, including strict six purge; strict event-mean NLL 2.0850 → 2.0694, leave-one-event-out improvement 0.0049–0.0206. These are four correlated event clusters, not a large independent-game statistical CI.

The 290 prefix observations repeat prior-turn witnesses (e.g. earlier pair available at later prefix). The 698 count is **not** 698 independent turns or players. Primary/strict arms share the same queue truth; do not add their denominators. Some unknown registrations remain unsupported and the full-team exact-copy branch remains scarce. UNKNOWN is still too conservative; this is calibration of joint set categories, not calibrated action likelihood/win probability. Speed uncertainty improvement is directionally good but modest; real hidden spreads remain unobserved. End-to-end strategy improvement and availability have not been tested. No promotion based on this pilot alone; first validate actual diverse SP/rare order mechanics and evaluate downstream practice decisions at equal clocks.

Reproduce on pinned M-D offline research checkout, copying paired frozen `observed-sets.json` and `registration-teams.json` into out/ (hashes in summary):

```sh
node --test research/meta_belief_v2/order.test.cjs
node research/meta_belief_v2/diagnose_old.cjs research/meta_belief/holdout-prefixes.json.gz
node research/meta_belief_v2/generate.cjs out/order2-heldout.json.gz
node research/meta_belief_v2/replay.cjs research/meta_belief_v2/holdout-prefixes.json.gz
node research/meta_belief_v2/score.cjs research/meta_belief_v2/holdout-prefixes.json.gz out/order2-results.json
```

Only offline simulated positions; no live or stable changes, no train/test reuse for future claims.
