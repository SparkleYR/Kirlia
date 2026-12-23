# Lean planner: availability, tournament validation and threat coverage

**Decision: keep lean available for offline practice; do not replace the default planner, preview policy or terminal evaluator.** Four new rosters favor lean on both availability and wins, but the last 5% of decisions still take about five seconds and narrower reply search discards threats. No live phone inputs, device controls, neural retraining or model changes are involved. All scores below are simulation results, not tournament wins.

## Tournament test

Four new public registrations, four different organizers: third of 86 (Battle Chateau), fourth of 192 (VGC Trainer School), third of 72 (Chadweezy95), third of 28 (Sunday Showdown). Select by placement/provenance **before** the trial, not by success against Kirlia. Every six differs by two or more species from the earlier tournament cohorts and the other selected sixes. These are new compositions, not completely unseen Pokémon: 15/24 individual set signatures already occurred in the screened data. Entrant counts are standings rows. [Event links, accepted/excluded placements and prior overlap](../tests/fixtures/competitive/md-elite-panel-v2.json). Public registrations do not establish exact spreads, played leads or human intent; the evaluator fills unreported fields deterministically and checks native M-D legality. This is not a verified top-ladder sample.

**32/32 complete games, all fallback choices included.** Same 5-second parent acceptance clock, 8,192 native-choice ceiling, fixed own four/order, two seeds, both seats. Across the 16 match conditions, both the defensive policy and a separate independent search policy play both opponents' bring orders. Within a roster the schedule balances but does not independently cross seat, order, seed and policy. Forced replacements use the first legal choice for both arms. First-valid latency is conditional on accepting a computed choice; a legal first-choice fallback doesn't count. Total includes misses. Native calls count actual simulator choices, not CPU seconds; a cutoff count can be a lower bound.

| | Stock | Lean |
|---|---:|---:|
| Wins | 9/16 (56.25%) | 12/16 (75%) |
| Decisions | 118 | 113 |
| Generic fallback | 13 (11.0%) | 4 (3.5%) |
| Clock expired, with or without earlier answer | 53 (44.9%) | 14 (12.4%) |
| First valid median / p95 | 353 / 3,963 ms (105 valid) | 172 / 2,922 ms (109 valid) |
| Total median / p95 | 4,285 / 5,055 ms | 1,915 / 5,014 ms |
| Native calls observed | 26,952 (47 lower bounds) | 17,682 (12 lower bounds) |

Wins by roster, **stock → lean**, each out of four: Chateau **1→2**, School **4→4**, Chadweezy **4→4**, Sunday **0→2**. Paired mean +18.75 percentage points; exhaustive resampling of the four roster clusters gives a **descriptive 95% interval 0 to +37.5 points**. Do not treat turns, seats or seeds as independent tournaments. Wins vs defensive 5→7/8, vs independent 4→5/8; 3456 order 5→7/8, 5612 order 4→5/8; seeds 64901 5→6/8 and 64933 4→6/8. Reference decisions themselves fell back 9/118 when playing stock and 6/113 when playing lean. No claim that either reference policy is stronger than a skilled human. Four two-core Linux shards ran under concurrent load; two CPU affinities per shard are not two exclusively reserved physical cores. Wall time, misses and downstream trajectories can vary by machine. Wins cannot isolate the effects of search, availability and different visited states. No elite-roster four-arm neural ablation here.

## Why did five turns have no native calls?

The historic turns 5–9 have no worker phase stamps. **Their exact cause remains unknown.** The new offline worker exposes parent projection, adapter, submission, dispatch/ready and mapping times, atomic markers before/after world construction, legal generation, actor, ranking and transitions, initial native work, emitted progress, return, and retirement. A missing mark means *not observed by cutoff*, not a measured duration of zero. Parent generation and legality/deadline checks remain authoritative; no expired work promotes a recommendation.

* Original Arena #7 seed/seat rerun: native win in five turns, **not the original trajectory**. On turn 3 the adapter took 40 ms and the parent submitted at 95 ms. The replacement worker never reported ready or received dispatch before cutoff: **zero calls, generic fallback**. On turn 5 it became ready at 3,566 ms; six calls were observed but no incumbent made it through by cutoff. Zero-call and no-answer are not synonyms. [Diagnostic](evidence/elite-phase-arena-reprobe-v2.json).
* In the new campaign all four lean misses were zero-call: two explicit nonjoint gates and two warmup/readiness timeouts before dispatch (Chadweezy turn 2, Sunday turn 4). Stock's 13 misses included six such readiness timeouts, two nonjoint gates and five timed-out decisions with positive native counts. This establishes specific mechanisms in new games, not the cause of any historical turn.
* Controlled paused-worker experiment: on five successive synthetic late boards with a five-second clock, a deliberately inserted six-second stall **after dispatch, before world construction** gave five legal zero-call fallbacks. The sixth unperturbed board returned a computed action after 30 calls. This distinguishes a second mechanism from the organic pre-dispatch misses; it does not establish OS contention or explain the historical five. Regression coverage distinguishes a pre-native world-build stall, rejection during mapping and successful recovery. [Control](evidence/elite-phase-delay-v2.json).

A next reliability candidate is to prepare the replacement worker during actual inter-turn idle time after a timeout. Measure shutdown, preparation, overlap, CPU, total match time and deadline misses together; simply paying an unlimited warmup outside each decision would be a misleading fix.

## Team preview: choices and complete continuations

[Closed-sheet algorithm, search space, timing boundary and limitations](robust_preview_v1.md). Fixed own team; stock, prior coherent and new robust previews; three opposing fours/leads (1234, 3456, 5612); both seats × two seeds × four rosters, **144/144 complete frozen-actor continuations**. Scoring includes guard+attack and defensive switches into reserves across 90 own partitions, 90 opposing partitions and three profile hypotheses. It is not exhaustive native play or a posterior on hidden sets. Both challengers retained the stock recommendation where data was insufficient (2/4). This is not a generic fallback.

| | Stock | Coherent | Robust |
|---|---:|---:|---:|
| Wins / 48 | 32 | 38 | 40 |
| Order changed vs stock | 0/4 | 2/4 | 2/4 |
| Warm selection median / p95, ms | 864 / 961 | 1,724 / 2,815 | 924 / 1,291 |
| First valid p95, ms | 494 | 591 | 642 |
| Clock expiry / generic fallback | 0 / 0 | 0 / 0 | 0 / 0 |

Per registration, **stock/coherent/robust** wins out of 12: Chateau **10/10/10**, School **2/8/6**, Chadweezy **12/12/12**, Sunday **8/8/12**. By opposing order (out of 16): 1234 **10/12/16**, 3456 **14/14/12**, 5612 **8/12/12**. Robust loses ground under one plausible bring order. Robust vs stock +16.7 points, four-cluster interval **0 to +33.3**; coherent +12.5, **0 to +37.5**. Worker startup is separate (median 2.9–3.1 s; maxima 4.0–7.0 s across arms). p95 across just four picks is the maximum. Do not deploy from this pilot.

## Endgames worth measuring

Eight constructed cases × both seats: Tailwind and Trick Room expiry, priority denial, recovery with limited PP, consecutive Protect, preservation, 2v1 and forced replacement with two actual choices. The challenge includes 2v2s. Independently probed alternative actions (disjoint seeds, fixed opponent action/continuation) before interpreting outcomes: **10/16** board-seats from five cases had materially different terminal outcomes, **6/16 had no sampled separation**, no censorship in 304 probes. Non-separation does *not* prove already-decided play. The repeated-Protect, forced-replacement and 2v1 cases did not pass that test; do not count them as strategic validation.

Same cap of 288 native **transitions** (not the tournament choice counter), 5 s per root; shallow baseline vs broader challenger with paid terminal sweeps, six held evaluation seeds, varying fixed continuation opponents. Both won **72/96**, no censored results, **zero better, zero worse across the 60 continuations on independently sensitive boards**. Selected commands differed in 8/16 cells without changing held outcomes. Cost: **3,699→3,018** transitions; selection median **5,001→3,117 ms**, p95 **5,069→5,071 ms**; fallback **0/16 both**, cutoff **10/16→3/16**. Guidance completed 178 terminal sweeps. This is evidence for efficiency on these fixtures, not better strategy. Root widening and terminal sweep allocation are bundled, not a terminal-only ablation. The tests measure returned time separately from valid incumbents.

## Hidden speed and lost threats

* Native two-seat controls cover Swift Swim, Chlorophyll, Slush Rush, consumed-item Unburden, active vs suppressed/lost Scarf, uncertain Tailwind expiry and Quick Feet with paralysis. Stats and action ordering are checked independently of any inferred item. A fainted or fully paralyzed attacker need not appear in the move log. The old experimental cheap ranking screen gets concrete cases wrong: the Scarf control's speed remains 231 with a lost item or under Magic Room instead of native 154, only the active Tailwind endpoint is scored, and Quick Feet is not modeled. Unknown items cannot be identified from one observed move order.
* Eight paired tournament openings (four rosters/both seats; same projected input and fixed 3 s/240 choices). Both sets of three worlds covered the true *sign of the two leading active Pokémon's Speed difference* **8/8**. All third-world replacements were additional move coverage, not a new Speed inversion. Three selected commands differed; risk had two generic fallbacks vs stock three. Stock/risk expiries 4/8 vs 5/8, total median 2,744/3,003 ms; p95 3,043/3,254 ms. These counts are noisy; against the one fixed reply on these assumed builds, resulting KOs differed on two board-seats. Not a complete match or a guarantee all important orders/items are covered.
* Separate native exhaustive control: all usable opponent replies against one fixed split attack/common RNG in 28 **related** synthetic board configurations. Score first by KOs inflicted, then total fractional HP removed. Expanded retained the exact worst realized response on **15/28**, lean **8/28**; lean lost seven matches (four Unburden variants, three Tailwind). Both retained a positioning option **28/28** and the maximum immediate KO count **28/28**. Example: one Unburden board's worst reply took one KO **plus 31% of another Pokémon's HP**; the lean list retained the KO but missed that extra damage. This is not a minimax action or win-rate oracle. It establishes that preserving a class label, even the correct speed order, does not preserve the best joint threat. Do not claim coverage is solved.

## Reproduce and inspect

No private trace, models, full tournament exports or device data are in these outputs. The [portable evidence index](evidence/elite-v2-SHA256SUMS) lists checksums. From this checkout, official simulator build and M-D database installed as in [practice setup](MD_SIMULATED_PRACTICE.md):

```powershell
python tools/cache_tournament_panel.py --elite --fetch
node tools/elite_panel_v2.cjs
$models='out/engine/md/audit-v2/validated/models'
$db='out/champions-md.db'
$sha='1eb5dcc34ba5e11038aea7aea6a0ae6c1fb5e15e9d773d62e91368921b3169fb'
foreach ($r in 'chateau','school','chad','sunday') {
  $env:ELITE_ROSTER=$r
  node tools/elite_phase_trial.cjs $models $db out/elite-panel-v2.json $sha "out/new-elite-v2/$r"
}
Remove-Item Env:ELITE_ROSTER
python tools/elite_phase_report.py out/new-elite-v2
python tools/elite_phase_report.py docs/evidence/elite-phase-v2.jsonl.gz
python tools/robust_preview_report.py docs/evidence/elite-preview-v2.json
python tools/endgame_guidance_report.py docs/evidence/elite-endgame-v2.jsonl --probe docs/evidence/elite-endgame-probe-v2.jsonl
node tools/phase_reliability_control.cjs
node tools/speed_reply_retention.cjs
node tools/speed_risk_controls.cjs
node tools/speed_risk_positions.cjs $models $db out/new-speed-v2.json
```

To regenerate endgame rows, run `node tools/endgame_guidance.cjs` and `node tools/endgame_guidance_sensitivity.cjs` separately, saving each output as UTF-8 or ASCII JSONL. For Arena #7, reconstruct the previous sealed panel as in the [original study](MD_TOURNAMENT_PRACTICE.md) and run `node tools/phase_practice_reprobe.cjs MODELS DB out/tournament-panel.json 787bf921905ff2a41364fe6b5c41e94132d08c50e7c40197c6670c8df9bd8ec5 out/new-arena-reprobe.json`. Archived row reports require only Python's standard library. For a fresh experiment use an empty output location; clocks and exact actions can legitimately vary on different machines.

**Local verification:** Linux, Python 3.12.16, Node 24.24.0. Python CI entrypoint: 412 tests, 0 failures/errors, 15 pre-existing allowlisted optional skips. Full JS suite: 223 tests, 215 passed, 8 existing independent-reference TODOs, 0 failures/skips. Native CTest: 1/1. Normal offline CLI (`snow-clock-3`, seed 63211, seat 1, `--lean-replies`): completed the five-turn loss with five computed recommendations and no fallback. A single smoke game is not effectiveness evidence. Hosted Windows/Linux matrix status is separate from these local results.

Next study: [rated ladder-composition ablations and coverage tests](MD_RANDOM_ABLATION.md); [play a complete offline game yourself](MD_OFFLINE_ARENA.md).
