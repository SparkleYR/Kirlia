# Clock latency: what can be reused safely?

This is a source audit plus existing **development-only** observations. No new simulation was run for this note, no sealed benchmark data was read, and nothing here claims a measured acceleration or hardware latency improvement.

## 1. Where stock search repeats work

In `src/python/kirlia/simulator/live-model.cjs`, `createPosition` builds a battle from one scenario and the ledger, initializes it with two `Battle.choose` calls, restores observed mechanics, and makes its move request. Define:

- **W**: number of forecast worlds.
- **C**: common legal root candidates after screening.
- **Rᵢ**: screened replies in world i.
- **S**: first root samples (2 normally, 6 for the special repeated-guard endgame condition).
- **F**: finalist count (ordinary path starts at three and can add challengers, capped at six; deliberate `audit_moves` mode may retain more).

A completed ordinary joint request has the following construction/transition structure:

| Source stage in `analyzeLive` | Scenario root reconstructions | First-step simulator transitions |
|---|---:|---:|
| Damage and candidate screening, around line 731 | W | No joint advance; each considered damage move/foe target is independently cloned for low/high rolls |
| First root scoring, around line 844 | W | C × S × Σ Rᵢ |
| Optional frozen-policy extension, around line 991 | W, only if depth 2, active actor, preservation candidate, known own four and opposing reserve evidence | Up to 6 selected candidates × Σ Rᵢ |
| Second-turn refinement, around line 1033 | F × W for completed depth-two finalists | Up to 2 selected replies × refinement samples × F × W |

The optional extension sets each root to the same sample-zero seed used in first scoring. Refinement also uses the first-pass seed function and previously selected root commands/replies; ordinary refinement uses sample zero, and repeated-guard refinement uses the full repeated-guard sample count. Consequently those are **repeat requests for the same first-step logical transition** within a request, before a different continuation calculation. This does not mean their complete continuation scores are interchangeable, or that their serialized logs are necessarily byte-identical.

One potential engineering experiment is to serialize an immutable scenario root once, then clone it per simulation, and separately retain a bounded immutable successor snapshot for repeated world/root-command/reply/seed keys. Correctness requires preserving observed state, requests, RNG, transition logs and log offsets; the successor must be cloned before any continuation mutates it. Serializing and restoring a battle also has cost. No speedup from this change has been measured.

The existing `sharedFollowups` groups continuation *views* and selects one shared legal action after all branches have been evaluated. It prevents using privileged hidden-world-specific followups; it is not a simulator transition cache. The existing `owner.legal` uses a cloned battle and `Side.choose` probes, so a reported `Battle.choose` count does not capture every legality probe or amount of CPU work. Damage range clones, event dispatch, hashing/state serialization and Python projection also consume time.

## 2. Existing measurements and count checks

On the saved three-world synthetic development forecast, the exact production request was joint, depth one (short-clock mode), and `use_actor:true` in each world.

From the existing one-position profiling outputs:

| Policy | Actual counted Battle.choose calls | Offline profiled wall time |
|---|---:|---:|
| Actor (first forecast world) | 2 | 226 ms |
| Staged | 390 | 10,695 ms |
| Stock combined | 2,916 | 67,076 ms |

These profiles ran synchronously, on a variably loaded cloud executor, not under the hard-clock cutoff, and exclude the complete capture/display pipeline. CPU samples are self-time samples, not inclusive/additive layer attribution. In the combined profile, leading sampled functions included event callback lookup (23.1%), event-handler lookup (11.4%), Pokémon event-handler lookup (6.2%), event execution (5.9%), and battle deserialization (2.5%). This identifies areas to profile more carefully, not predicted savings.

The combined request's 2,916 calls are consistent with exactly six scenario reconstructions (three screening plus three scoring, 12 initialization calls), leaving 2,904 calls = **1,452 initial joint transitions** at two choices per transition. This is a source-derived breakdown of an existing actual total, not a separate instrumented call-category tally. This depth-one request did **not** run the optional extension or second-turn refinement. Those duplicate-root-transition opportunities apply to depth two, not this specific slow short-clock profile.

The staged candidate already retained three roots and caches identical scalar evaluation cells across its own stages. This profile logged:

- Actor: 6 actual choices across three scenario constructions.
- Screened: 4 candidates × 6 world/reply/seed cells = 24 transitions, 54 cumulative choices.
- Refined: 8 candidates × 24 cells = 192 total comparable cells; 24 had already been evaluated, thus 168 new transitions; 390 final cumulative choices.

This is an observed count saving of 24 duplicate transition requests/48 choice calls inside that staged computation versus evaluating both stage grids independently. It is not a measured runtime speedup. The policies evaluate different candidate sets/replies, so their wall times do not isolate the effect of caching.

The earlier synthetic `guard-switch-rain` control had W=1, C=12 and eight screened replies. In that nonmanual depth-one audit the root scoring therefore uses 12×8×2=192 joint transitions and two root reconstructions. Its depth-two equivalent has three finalists, hence five scenario-root reconstructions in total and six repeated root-step requests before two-step continuation. This is derived from the recorded fixture shortlist and source, not a new runtime measurement. See [the controlled horizon diagnosis](MD_RAIN_HORIZON_DIAGNOSIS.md) for why merely spending more work on this board did not guarantee a better decision.

## 3. Forecast and recommendation caches that already exist

There are important distinctions between the production advisor and the clock benchmark:

- `src/python/kirlia/live_planner.py` constructs/deduplicates candidate scenarios before computing its exact one-entry result-cache key (sorted JSON of scenarios, ledger state, joint flag and depth, around lines 323–329). A repeated key skips the Node model RPC, but scenario construction has already run.
- `src/python/kirlia/md_live.py` reuses the completed background search for an unchanged rich signature (around lines 146–165), including match generation, decision epoch, numerical state, own brought lineup, move/ability/item/nature/EV evidence, PP availability, opponent roster and relevant menu state. It retains a menu recommendation/reference only while the same position key remains valid and age gates hold (around lines 71–115), not blindly across a resolving turn. It separately caches preview by its precise key.
- `MDField._compatible` already has a 512-entry LRU on compatible opponent-set hypotheses keyed by species, revealed moves, item, ability and partners. Reusing these prior-set queries is not equivalent to caching a completed forecast or recommendation.
- `tools/bench_frozen_bundle.py:evaluate` deliberately clears `planner.cache_key` per timed input and intercepts the actual production request in `--scenarios-only` mode, returning it before the Node simulation call. This ensures the benchmark times fresh forecast work instead of silently inheriting a recommendation. The persistent Python adapter may still benefit from warm resources and the set-prior LRU.
- For each clock decision, `tools/bench_clock_games.cjs:164–179` extracts the full public spectator log prefix, constructs a public view and calls the verified adapter. `tools/bench_public_view.cjs:9/65` reparses the prefix rather than maintaining an incremental public parser. This is another potential optimization, but it requires exact event-order and reconstruction equivalence tests, especially for switches, forms and late evidence. A timed-out worker is not permitted to publish an old-position result.

The single saved exact production request recorded Python preparation 5.46 ms and construction 61.10 ms, total 66.60 ms, and no simulator RPC (scenario-only capture). This is one development sample, not a population or hardware latency estimate.

## 4. What repeated in the existing saved development inputs?

Only projected inputs, not raw spectator log prefixes, were saved. A hash-only comparison (canonical JSON, excluding the request correlation ID) found:

- 20 projected decision rows from a known seat-swapped development pair.
- 10 distinct complete projected inputs: each repeated exactly twice, one pair per turns 1–10.
- Hashing scenario+ledger alone also yielded 10 distinct projections.
- The separately saved opening projection is extracted from this dataset and matches two existing rows; it is not an independent extra decision.
- The saved exact production forecast file contains only one request, so recurrence of exact *production forecasts* across all 20 projections was not measured.

This shows exact repetition in the stored public projection/input of that deliberately paired synthetic development trial. It does **not** establish byte-identical raw public prefixes, cross-turn repetition in ordinary phone battles, or generally frequent production cache hits. Do not reuse forecast results across arms/seats during the frozen timing experiment: that would remove work unequally and change the protocol. Any caching comparison should use a separately frozen cold/warm policy.

## 5. Safe optimization order

1. Profile root construction, immutable snapshot restoration and transition execution separately on independent development scenarios. Record counts, memory, wall-time dispersion, legal output and state-equivalence checks.
2. If beneficial, reuse exact within-request root/successor snapshots with a bounded cache. Validate replay logs, legal requests and outcome equivalence, including Mega, weather, timed effects, forced replacement, no-target modes and special guard seeds.
3. Consider incremental prefix projection and exact full-input forecast reuse only with dedicated equivalence tests and cache invalidation. Never cache across turns by species or HP alone: PP, boosts, weather/terrain, field timers, items, abilities/forms, replacement state, unseen-set hypotheses, world index, legal actions, revision/model, policy arm, seed and clock/budget context can all matter.
4. Measure normal and hard-clock timing on a fresh paired roster panel; count actual work even for interrupted decisions, preserve current-position legality gates, and report first-valid/last-valid rates and decision outcomes. Do not equate a reduction in simulated choice counts with a measured end-to-end speed increase.

No production default or frozen benchmark source changed for this diagnosis.
