# Deadline-constrained M-D practice decisions

**Scope:** opt-in offline study and completed-game review only. Nothing here attaches to a ranked or tournament battle. The published mechanical/capture fixes, stock policy and model weights are preserved. No retraining. See also the [earlier no-deadline benchmark](MD_COMPETITIVE_BENCHMARK.md).

## What changed

The stock search exposes one answer after its full calculation. A separate experimental policy now sends a legal paired action early, then replaces it **only** after a comparable, fully completed search stage. All stages use the production Python forecast; no player-specific weight files or archived frames are shipped.

1. Reconstruct the three public-information worlds once. Map a proposed action by actor/move/target/switch identity into each world's own legal choices, not by assuming move order is identical. Use the actor for the first shared legal incumbent.
2. Nominate distinct alternatives from the actor and tactical policies. Screen four candidates against up to two defensive/offensive replies and one seed per world; then refine up to eight candidates against four replies and two seeds per world. Stage utility is a bounded simulator board-value delta; this is **not** a full-game oracle. Use the same sampled response grid for candidate comparisons. Reuse completed candidate/world/reply/seed transitions across stages; never treat a half-finished row as comparable.
3. A separate worker performs search; the parent owns the clock and maps suggestions onto the current simulator request. A candidate is eligible only if the action maps legally **before** the absolute cutoff. Replacing an observation invalidates the old revision and clears its incumbent; late messages from a superseded worker cannot change the following state. With no on-time incumbent, the preselected shared first-legal fallback is played and counted. The defender has the same cap and clock. Forced replacements are shared deterministic legal choices, not credited to the controller.
4. Timeout stops the worker. A shared counter records real simulator choose calls even if a search is interrupted before emitting anything. Sampling/termination can lag the intended cutoff; the event-loop lag and cleanup are separate. An on-time suggestion that was available in the parent is distinct from a final return reaching the caller after cutoff. The auditor reports both. Neither measures display latency on a physical phone.

The only production diagnostic change is to distinguish a recognized but conditionally blocked decision from a ready recommendation. On the archived missed turn, one current own HP value was unread; using its cached HP would have been unsafe. See the [controlled before/after and counterfactual](MD_HP_GUARD_DIAGNOSIS.md).

## Controlled development profiling

The opening is from the original development Trick Room roster, with known own four and a spectator-prefix enemy view. Three worlds were reconstructed by the verified private execution bundle. Individual figures below are single cold-profiled engine calls under variable cloud load, not controlled throughput estimates.

| Arm | First available → last available | Actual simulated choose calls |
|---|---:|---:|
| Actor only | 0.226s | 2 |
| Staged | 0.635s actor → 2.185s screened → 10.67s refined | 390 |
| Stock combined | 67.08s, first and final | 2,916 |

In the staged call all three worlds had 166 jointly legal actions; only eight progressed to the final shortlist. Reconstructed worlds used six choose calls. The 4×2×1 preliminary stage across three worlds used 24 simulated transitions; the 8×4×2 stage reused these 24 of 192 cells and evaluated 168 new ones. Stock and staged both spent the largest sampled self-time share in Showdown's event callback lookups (about 23%); these samples do **not** justify bypassing effect processing. There is no cross-turn cache using a stale opponent forecast. The warm model is reused, but each distinct public ledger/HP/reveal state gets its own forecast. This preserves reveal adaptation; overhead is exposed as Python preparation/construction, adapter transport, worker setup/recycling, engine and mapping times rather than charged to a single opaque score.

The stock depth-one call constructs each of its three scenario roots twice (screening, then scoring); each root setup makes two choose calls. That leaves 2,904 choose calls, consistent with 1,452 two-side first-step transitions. The staged scorer reconstructs three roots once and reuses 24 transitions across its two refinement grids. Full depth-two stock logic can reconstruct the same root for finalists and replay first transitions with matching sampled seeds before different continuations: an immutable successor snapshot is a potential reuse boundary, **not** a validated speedup. Log history, pending requests, battle RNG and effects must survive any snapshot; no cached mutable battle object is shared here.

In 20 saved development projection inputs from alternate seats, there were ten unique full projection+ledger payloads after removing diagnostic IDs (one repeated pair per turn). This is not ten proven repeated camera frames: the raw spectator streams were not retained. The production planner already has an exact one-entry model-result cache and the advisor can reuse a completed future for a richer state/revision signature. Rebuilding a forecast still costs CPU before an exact key matches, while compatible revealed-set hypotheses already have their own LRU. The controlled harness intentionally does **not** share answers between arms. A cross-turn cache keyed merely by species or HP would be unsafe when moves, PP, revealed items, timers, reservations or the current legal menu change.

A separate 5s **development-only** staged full battle ended after seven decisions. All seven had a legal on-time incumbent; the first-valid median was 0.564s (maximum 3.790s), while final return median was 4.493s (maximum 5.165s). Three workers reached their deadline and used an incumbent. The distinction matters: seven answers available before cutoff is not seven calls that returned before cutoff. This earlier development smoke is not a primary held-out result.

## Frozen comparisons

Two contracts were frozen before new holdout outcomes. Source, runtime adapter, model, roster panel, legal fallback, response policy, practice four, 8,192-simulator-choose ceiling, six roster IDs, seed 62311 and both seats are matched. **Each contract is 60 whole battles:** five arms (actor, search-only, stock actor-assisted, independent, staged) × six new rosters × two seats. The six archetypes are Trick Room, Tailwind, rain, snow, Commander and redirection. The broader frozen [panel](../tests/fixtures/competitive/md-clock-holdout-v1.json) contains 22 new synthetic sixes over 11 archetypes, plus 11 earlier development homes. Complete sixes are novel relative to earlier panels and the source roster keys; individual registered Pokémon sets can recur. This is not an independent sample of human tournament opponents.

| Contract | Outer clock, starting before public view construction | In-game seconds shown to policy | SHA-256 |
|---|---:|---:|---|
| [5s](../tests/fixtures/competitive/md-clock-contract-5s-v1.json) | 5,000ms (stricter response target) | 18 | `8797002aac1c4f9ffd083ed62ce62334e3b9e29bb3d317d68700a39620829242` |
| [18s](../tests/fixtures/competitive/md-clock-contract-18s-v1.json) | 18,000ms | 18 | `05d60cf02a2f855387baddd7521ba2629c4ad49e4fd149025ce90e60949bf64c` |

The parent-side clock includes log projection, legal menu enumeration, public-state hydration, production forecast, serialization/scheduling, worker computation and legal command mapping. A fixed old-development readiness probe warms the forecast, policy and reference workers before each game; cold initialization and cleanup are recorded separately. Reinitialization after a timeout is **not** silently excluded from later inference. A first-legal fallback or accepted earlier incumbent affects the actual played game: we never score a hypothetical late win. The same fixed reference and seed/seat pairing reduce variance, but trajectories/RNG consumption diverge after different decisions. Different rosters, not individual decisions or seats, are the uncertainty units. Do not pool contracts.

**Decision gate:** no strategic default adoption unless all six independent synthetic roster blocks complete in the relevant paired comparison, the lower roster-bootstrap bound exceeds zero versus stock, first-legal fallback does not worsen, no illegal/stale decisions appear, and gains replicate against different policies and practical hardware. The actor-only anchor distinguishes a faster legal first answer from genuinely better search. The preview challenger and terminal evaluator from the earlier work remain experimental; neither is promoted here.

## Completed primary comparison

### 5-second hard cutoff

All 60 of 60 registered games completed. The table credits only the actual simulated outcome, including fallback decisions. Latencies are host seconds; first-valid latency is conditional on having a legal incumbent.

| Arm | Wins/games | On-time incumbent | Shared fallback | Clock expired¹ | First valid median / p95 | Final return median / p95 | Choose calls median / p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| actor | 6/12 | 70/78 | 8/78 | 0/78 | 0.20 / 0.63 | 0.18 / 0.60 | 2 / 2 |
| search-only | 2/12 | 33/151 | 118/151 | 114/151 | 1.69 / 4.60 | 5.00 / 5.05 | 206 / 572 |
| combined | 2/12 | 46/151 | 105/151 | 103/151 | 1.64 / 4.71 | 5.00 / 5.11 | 152 / 852 |
| independent | 8/12 | 104/110 | 6/110 | 0/110 | 0.47 / 1.63 | 0.45 / 1.61 | 32 / 44 |
| staged | 5/12 | 91/113 | 22/113 | 67/113 | 2.07 / 3.63 | 5.00 / 5.05 | 178 / 390 |

¹ Reaching the clock can still preserve a legal incumbent already sent to the parent; it is not synonymous with falling back. Choose counts include the shared counter sampled when the parent observed the cutoff. They do not measure serialization/damage evaluation; scheduler lag or work between snapshot and termination can affect them.

| New roster (two seats each) | Actor | Search only | Combined | Independent | Staged |
|---|---:|---:|---:|---:|---:|
| commander-clock-2 | 0/2 | 0/2 | 0/2 | 0/2 | 0/2 |
| rain-clock-2 | 0/2 | 0/2 | 0/2 | 0/2 | 1/2 |
| redirection-clock-2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| snow-clock-2 | 2/2 | 0/2 | 0/2 | 2/2 | 1/2 |
| tailwind-clock-2 | 2/2 | 0/2 | 0/2 | 2/2 | 0/2 |
| trick-room-clock-2 | 0/2 | 0/2 | 0/2 | 2/2 | 1/2 |

- staged minus combined: +25.0 percentage points (95% descriptive paired roster bootstrap +8.3 to +41.7; 6 roster units).
- actor minus staged: +8.3 percentage points (95% descriptive paired roster bootstrap -33.3 to +50.0; 6 roster units).
- independent minus staged: +25.0 percentage points (95% descriptive paired roster bootstrap -16.7 to +58.3; 6 roster units).

- combined: 46/151 final returns by deadline; on-time incumbents 46/151; chosen stages {'unreported': 105, 'stock-search': 46}.
- staged: 34/113 final returns by deadline; on-time incumbents 91/113; chosen stages {'refined': 34, 'unreported': 22, 'screened': 47, 'actor': 10}.
- Censored games and errors: 0. Defender shared fallbacks by arm: actor 6/78, search-only 92/151, combined 92/151, independent 6/110, staged 4/113.

**Interpretation.** Under this five-second end-to-end clock the staged policy yielded a legal recommendation on 80.5% of its decisions versus 30.5% for stock combined. Its extra three wins over stock were split across rain, snow and Trick Room, not concentrated in redirection, which every policy won. Staged nevertheless lost both Tailwind games and trailed both faster anchors in total wins. A "95%" interval based on six non-randomly selected synthetic rosters and only two seats per roster is a descriptive resampling of these six results, not tournament-population coverage. Numbers of decisions differ because each policy's actual choices change the subsequent battle. The bootstrap does not adjust for selection bias, shared roster source, seed or fixed opponent. **Do not promote staged search or retrain the actor on these results.**

All five arms lost both Commander battles. The frozen input adapter rejected the form identity in 8 actor, 6 independent and 12 staged decisions, all in Commander. Replaying the public synthetic command sequence showed that a Mega Tatsugiri-Stretchy was normalized to generic Tatsugiri and then rejected because the registered preview contained the specific Stretchy form. No affected game was removed or rerun. In each 46-turn Commander game played by stock search, the common defensive opponent also fell back every decision. Thus the Commander row measures this system, including its failures, rather than pure tactical strength. No played candidate had a stale-state publication in this corpus. Legal fallback use and successful response received before cutoff are reported separately from the final host return's wall time. The two latency distributions have different denominators, so an all-decision median can be lower than the first-valid conditional median.

Before each game the fixed development probe took median 3.03s (production forecast), 2.29s (decision worker) and 2.59s (reference worker), reported separately from the timed active decision. The 60 games consumed 33.63 aggregate minutes inside the game runners, plus process/launcher/initialization overhead. Reported choose calls are simulator work, not CPU seconds or phone latency.

**18-second sensitivity:** all 60 of 60 games in the separate preregistered [18-second campaign](MD_CLOCK_SENSITIVITY_18S.md) completed. Staged won 6/12 versus stock combined 3/12, a paired difference of +25 percentage points (descriptive roster bootstrap -16.7 to +66.7; six roster units). Do not pool the campaigns: they reuse the same roster/seed/seat units. For reproduction after subsequent engine changes, use the exact [original frozen source revision](MD_CLOCK_REPRODUCTION.md), not an unsealed replacement revision.

The complete synthetic per-game and decision-level [numeric evidence and decoder](evidence/README.md) reproduce the sealed reporter summaries, including paired intervals, node and timing denominators, without including raw actions or private traces.

## Reproduce or resume

Install the pinned public simulators and both catalogs. For exact execution supply a local, verified model directory and use a Python environment with Kirlia installed. Output directories are private working data; do not publish personal recordings, model files or requests.

```sh
node tools/clock_panel.cjs
python tools/clock_trial.py run --contract tests/fixtures/competitive/md-clock-contract-5s-v1.json --directory out/clock-study/5s --models /path/to/private/models --database out/champions-md.db --python /path/to/python
python tools/report_clock_games.py --contract tests/fixtures/competitive/md-clock-contract-5s-v1.json out/clock-study/5s/completed/*.jsonl
```

To run the second registration substitute `18s` in the contract and output paths; use a separate report. Rerun the same command only when the previous launcher has exited. Each terminal result is written without overwriting earlier results; incomplete attempts have per-decision progress logs and are not counted as losses. The launcher checks source/fixture hashes and game metadata before resuming. `--max-games 1` is useful for incremental verification. On shells not expanding wildcards, pass the individual completed JSONL files.

To review a **saved** practice forecast, `node tools/review_clock_position.cjs --input saved-public-forecasts.jsonl --arm staged --deadline-ms 5000 --budget 8192`, with records `{"revision":1,"request":...}`. For a development profile run `node tools/profile_clock_position.cjs saved-development-request.jsonl combined` and repeat with `staged`. The CLI does not capture a device or integrate with competition.

## Related verification

- [Separate sealed strategy factorial results](MD_STRATEGY_FACTORIAL_RESULTS.md), with treatment-exposure controls and public numeric evidence.

- [Root reconstruction, forecast caching and transition-count diagnosis](MD_CLOCK_LATENCY_DIAGNOSIS.md)
- [Why the rain endgame gave up the better retained action](MD_RAIN_HORIZON_DIAGNOSIS.md)
- [What the Choice Specs / Assault Vest references establish](MD_ITEM_REFERENCE_AUDIT.md)
- [Protocol for independently labelling and grading a current-device practice recording](MD_DEVICE_VALIDATION.md)
- [Public postgame reply coverage](MD_PUBLIC_REPLY_COVERAGE.md): individual represented/legal labels 11/11, but complete represented/legal joint pairs 3/5. The screen omitted two genuinely represented legal pairs: Fake Out + Trick Room and double Protect. No voluntary-switch denominator at the seven measured cutoffs.
- [Preview first-turn stress diagnostic](MD_PREVIEW_DRAGON_ENERGY_DIAGNOSTIC.md)
- [Public set and joint reply coverage study](MD_TARGETED_PUBLIC_SET_REPLY_STUDY.md)
- [Mega and Trick Room execution-order diagnosis](MD_EXECUTION_ORDER_DIAGNOSIS.md)

The pre-experiment baseline `452e6148858a842d372a2b5a23662c125fcffe17` passed [all five GitHub Actions jobs](https://github.com/SparkleYR/Kirlia/actions/runs/51003092647): Windows and Ubuntu on Python 3.12/3.14 plus native C++. That result is for the baseline, not a substitute for running CI on this proposed change.
