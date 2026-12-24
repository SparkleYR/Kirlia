# A fallback for a fast, HP-scaled spread attack

**Scope:** optional standalone M-D practice, not a patch to an Android advisor. Double-click **Watch threat-aware practice.cmd** to watch and save one offline game; **Replay last offline practice.cmd** verifies it. On any supported host use `node tools/practice_spread_watch.cjs [seed]`. The default frozen-actor launcher is unchanged. No submitted commands, phone events, live overlays or postgame journals are inputs to this policy.

## Failure and change

In the reported completed game, already-active opposing Tailwind, full-health Regidrago and a possible lethal Dragon Energy were not missing facts. An unscored answer committed the slower Mega Salamence to Draco Meteor and switched its partner. Salamence did not attack. This was a **7-turn win**; the lost attacking opportunity is not proof the reported game would have been won or lost under a different line.

The experiment computes a backup before waiting for the actor. It reads the acting side's own moves, HP and current legal pairs, spectator-visible forms and effects, and **public** M-D sheet prevalence. A move occurring in at least 70% of the weighted species records (minimum count three) or a directly witnessed move can nominate a threat. This is not the probability it will be selected. The three modeled moves are Dragon Energy, Water Spout and Eruption, not species exceptions.

Only a high pre-action KO risk can trigger a change. The reserve compares the full legal pair, including a fresh guard, a riskier repeated guard, the **actual recipient** of a switch, and a timely legal Fake Out. A move's positive priority and a damaging hit before an HP-scaled attack can matter. Scores are rough conditional estimates, not native rollouts or KO probabilities. Speed uses an interval and distinguishes priority and ties. No actual opponent item, sheet, random number or input command is supplied. An accepted actor **always wins**. Fallthroughs remain labeled `public-rule`, `public-spread-reserve` or `first-legal`; a fallback is not reclassified as computed.

The final gate requires a material survival improvement (via guard, credible flinch or a replacement that can absorb the hit); offensive retargeting alone does not qualify. It vetoes a vulnerable entrant and a new severe exposure, keeps an unrelated partner's action, and declines to replace a sacrifice when its partner can still accomplish a meaningful attack. It does not ban simultaneous guards or require a switch. The optional calculation gets at most a 6 ms cooperative slice and declines partial menus. This is not a real-time guarantee: a slow OS timeslice, public parsing, native menu or cold runtime can still miss a deadline.

## Directed controls

`node --test tests/js/practice-spread-reserve.test.cjs`. A native sampled M-D doubles board establishes the speed-control turn, spends Fake Out and leaves both Regidrago and Mega Salamence healthy. Dragon Energy is **unrevealed**, not read from a secret opponent sheet. For the slow Draco plus switch anchor the screened full menu chooses a legal defense; the directed continuation leaves Salamence alive. The two-seat restricted-alternative controls distinguish a Fairy pivot, a vulnerable 1-HP Fairy entry and a guard. Fresh Fake Out lets Salamence actually attack; the spent move is absent from the native menu. Other controls cover a beneficial sacrifice, a speed tie, mid-grid timeout, invariance to changed hidden registration, and precedence of a completed mapped actor. These reconstruct a mechanism, not all the hidden facts or a counterfactual outcome of the original match.

## Outcome study

Full matches use a consumed RNG seed and deterministic independent replay of the terminal transcript. The opponent is a normally executing frozen actor. These are real simulated battles, not real player win rates. The controlled side uses the same public preparation, 15 ms delivery margin, allowed actions and warm actor path in both arms. A fault transport intentionally withholds an actor response until the cutoff (no artificial native calls). At a 150 ms deadline every decision is faulted; at 3 seconds only the first two move decisions are faulted. This measures how to respond to outages, **not** the stock timeout rate. Absolute wall times and the 6 ms gate can vary by host. The real normal-path smoke also verified one complete watch + replay, 4/4 actor decisions, no fallbacks (seed 61611); not a strength study.

Early version `ef3b3eb`, directed field vs broad screening: four tournament registrations, two relevant Regidrago teams and two other compositions, both seats. All-decision outage: **0/8 vs 0/8** (stock vs broad). First-two outage, two seeds: **6/16 stock vs 4/16 broad**. The broad arm rewrote both attacks to chase a second Dragon Energy; in a losing matched pair Whimsicott used Moonblast and Regidrago used Earth Power instead. Banked pressuring attacks were worth more than the one-reply assumption. This is **negative evidence**. A first rescue gate (`e3a21b6`) removed purely offensive rewrites but still lost one of the two previously winning seat controls by making a defensive switch; one recovered. Do not use either intermediate version as a strength upgrade.

The second gate registered **2/16 vs 2/16**, zero changed transcripts on a disjoint four-registration/two-bring-order panel; no evidence of benefit there. The final gate (`fba9415`) protects existing partner progress as described above. On the two previously regressed seat cells it restored the stock line and won **2/2 vs 2/2**, with identical stock transcripts; those are repair cases, not new wins. A separate full-menu native test starts with the actual default rule's own command at low companion HP and verifies the reserve changes it and saves Mega Salamence (not a forced win).

At 3 seconds the rejected broad version produced 28 public-rule + 4 threat-reserve fallbacks across 98 decisions versus 32/94 public-rule fallbacks; these include deliberate forced outages. Stock / broad final p50/p95 were 167/3,001 ms and 136/2,993 ms. The corresponding paired roster bootstrap interval on the score difference of −12.5 percentage points was [−37.5, 0]. Both arms missed some final wall-clock deadlines despite holding earlier backups. A capture-to-phone recommendation time has not been measured.

The aggregate campaign medians, p95s, all fallback labels, CPU cost, final deadline misses, per-registration scores and four-roster paired bootstrap intervals are available from the scripts/compact records below. At four independent rosters (and overlapping event histories across studies), even a zero four-roster bootstrap width for tied scores does **not** establish equivalence; repeated seeds/seats are not independent opponent registrations. Offensive pressure by the other opponent, an undisclosed item, a defensive switch, or **same-turn** Tailwind can change the correct play. The optional reserve intentionally does not assume Whimsicott sets Tailwind from preview. Exact speed modifiers, ranges across hidden builds, damage, interrupts and trade value are not exhaustively solved.

### Final independent challenge

Four tournament registrations (M-D), two new seeds and distinct bring orders, both seats, first two move decisions with a silent actor at an identical 3-second decision budget; **32 battles replay-verified**. No arm was retried for a loss or timeout. Two registrations were also in the intermediate panel; seeds/bring assignments are different. Two registrations are new to this sequence.

| Arm | Wins | Fallbacks/decisions | Threat overrides used | First legal backup p50/p95 ms | Final p50/p95 ms | Final deadline misses | Full-game CPU seconds |
|---|---:|---:|---:|---:|---:|---:|---:|
| stock | 7/16 | 32/93 | 0 | 13.89/79.3 | 148.51/2998.41 | 4 | 64.88 |
| reserve | 7/16 | 32/93 | 0 | 15.23/59.44 | 151.6/3028.18 | 8 | 68.58 |

Registration-level score pairs (stock, reserve), out of four each: recovery-top-6 (4, 4), recovery-top-3 (0, 0), recovery-top-1 (1, 1), recovery-top-4 (2, 2). 0/16 paired public transcripts changed. The paired point difference is 0 percentage points; the descriptive four-roster bootstrap is [0.0, 0.0]. Warm actor recommendations after the injected outages are not counted as fallback recoveries. A panel on which no challenged answers reach the final choice is a noninterference result, **not strategic improvement**. Keep this rescue opt-in.

### Reproduce

Requires the regular pinned M-D offline simulator (`python tools/setup_simulator.py --regulation M-D`) and Node. First two commands do not need a phone or a user-entered move:

```
node --test tests/js/practice-spread-reserve.test.cjs
node tools/practice_spread_watch.cjs 61611
node tools/recovery_watch.cjs replay
python tools/practice_spread_report.py --mode total docs/evidence/practice-spread-broad-total.jsonl.gz
python tools/practice_spread_report.py --mode first-two docs/evidence/practice-spread-broad-first-two.jsonl.gz
python tools/practice_spread_report.py --mode repair docs/evidence/practice-spread-gate-repair.jsonl.gz
python tools/practice_spread_report.py --mode confirm docs/evidence/practice-spread-gate-confirm.jsonl.gz
python tools/practice_spread_report.py --mode repair docs/evidence/practice-spread-final-repair.jsonl.gz
python tools/practice_spread_report.py --mode sealed docs/evidence/practice-spread-final-sealed.jsonl.gz
```

To generate new first-attempt full-game data on the final code:

```
node tools/practice_spread_trial.cjs --repair out/repair.jsonl progress-2
node tools/practice_spread_trial.cjs --sealed out/sealed.jsonl recovery-top-6 recovery-top-3 recovery-top-1 recovery-top-4
python tools/practice_spread_report.py --mode sealed out/sealed.jsonl
```

`--total` and `--first-two` on the broad code and `--confirm` on the intermediate code use their own published experiments; the archived files remain reviewable without checking out old revisions. Each output path must be new. Source registrations, events, placements, imputed fields and pinned bytes: `tests/fixtures/competitive/md-progress-holdout-v1.json` and `md-recovery-panel-v1.json`. The backup's models do not receive the opposing registration. Benchmark summaries include synthetic match digests and numeric telemetry only, no owner's phone recording. Parallel shards in the early studies were unpinned. The confirm/sealed campaigns pinned each registration shard to one CPU; don't compare wall time across different studies or hardware as a speedup.
