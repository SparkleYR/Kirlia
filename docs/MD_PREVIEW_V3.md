# Offline preview v3: predeclared design

Freeze before observing outcomes: fixed Kirlia own six, stock, the unchanged robust v2, and a challenger with the same 90 × 90 partitions. Build three potential opponent registrations from public species/priors alone, using top, fast and defensive biases. Use observed low-frequency signatures when the previous confidence threshold abstains, and a labelled itemless legal catalog stress build if no compatible observation is available. Enforce item clause, coherent 66-point spreads and native six validation; permit at most one simulated Mega per team per stress world. No true opponent sheet or practice match outcomes enter selection. Use the average of per-world row lower-quartile utilities and the negative upper-quartile *regret* (best own plan minus this plan in the same column), equal weights. Ties deterministic. No fitting after evaluation. Reuse unchanged static pressure, guard/switch and reserve/cross payoff terms; these are proxies, not a simulator or calibrated probabilities.

Evaluation: independent randomly sampled rosters from the sealed random-v3 panel; 4 roster clusters. Both seats; continuation seeds 61729 and 61751; per-roster opposing orders are a SHA256-seeded shuffle (seed 61001) of the six followed by balanced rotations 0,2,4; one defense-oriented unobserved EV variant and the normalized proxy spreads, all native-validated. Ordered four is frozen separately per selector/roster, five-second warmed availability cutoff and common first-legal fallback. Evaluate both arms of each comparison under the same continuations. Primary outcome: complete match wins including generic fallbacks. Report ties/losses, actual four/lead changes, cluster uncertainty, censoring and choice latency. No promotion based on this small study.

## Result: trust stock more than either preview challenger on this draw

The stock recommendation won **71/96 (74.0%)**. Both robust v2 and v3 won **63/96 (65.6%)**. The v3 selector now produced a native-valid hypothetical registration and an actual refinement for every roster instead of abstaining on two. It changed the selected four **4/4** times and the lead pair **3/4** times. These are improvements in coverage, not competitive strength. Keep stock; neither experimental selector is enabled in the default local arena.

| Selector | Wins by roster (24 each) | Wins by balanced bring rotation (32 each) | Wins at normalized / defensive spread (48 each) | Total median / p95 | First valid p95 |
|---|---|---|---|---:|---:|
| Stock | 9 / 18 / 20 / 24 | 20 / 31 / 20 | 34 / 37 | 408 / 570 ms | 303 ms |
| Robust v2 | 9 / 13 / 17 / 24 | 14 / 27 / 22 | 29 / 34 | 711 / 1,447 ms | 544 ms |
| Legal robust v3 | 11 / 13 / 17 / 22 | 16 / 25 / 22 | 27 / 36 | 843 / 1,297 ms | 528 ms |

All 288 arm-cells finished with native outcomes, zero draws. Identical choices within the same roster received the exact same result; **192 unique native games**, not 288 independent observations. Four players/rosters, not 96 independent groups per arm. In paired outcomes v3 beat stock 10 times, lost 18, tied 68; the four equally weighted roster differences give **−8.3 percentage points** (descriptive roster percentile bootstrap interval **−17.7 to +3.1**). For v2, **−8.3 points [−16.7, 0.0]**. On the third roster, switching plans dropped wins from 8 to 2 on the first rotation but increased wins from 4 to 8 on the third: selecting against just one opening would give opposite verdicts.

Each selector had four distinct timed decisions (reused across continuations), zero generic fallbacks and zero expiries. P95 is therefore the observed maximum here; startup is excluded (maxima: 2.71 / 4.12 / 3.02 seconds). Stock's generic fallback is legal bring 1234 when it has not computed a recommendation. Otherwise the stock computed choice is available during refinement. V2 lacked supported profiles on two rosters and kept stock; its other two selections changed both the lead and four. V3 could build all four using public observed signatures, including rare observations: **no catalog-generated fill was needed** in the twelve tested stress worlds. It scored 97,200 static payoff cells vs v2's 48,600. These cells are not simulator calls.

The hidden-build contrast changes **stat spreads only**; players' true items, ratings at season end, real spreads, actual bring orders and decisions were not observed. Both sides' fixed continuation policy is the packaged actor, not a tournament player. Static matchup pressure omits actual multi-turn win conditions and coupled weather/speed/targeting and assumes optimistic guard/switch responses. The experiment shows the risk of those estimates, not which approximation caused any individual loss. The [four public high-rated teams](MD_RANDOM_PANEL_V3.md) come from a voluntarily published frame, not a random sample of all ranked players. Reusing the same four for further tuning would turn them into development data.

## Reproduce

Install the pinned M-D native simulator and M-D database as in the [practice guide](MD_SIMULATED_PRACTICE.md), then run from the repo root with a fresh output name:

```powershell
node tools/random_ladder_panel_v3.cjs
python tools/preview_v3_trial.py --database out/champions-md.db --panel out/random-v3-panel.json --panel-sha d4bb326a80b2ac36c8a38fe3e7267436e86c1a050a741b2793aa4a642b3b4147 --out out/new-preview-v3.json
python tools/preview_v3_report.py out/new-preview-v3.json
```

To inspect the saved run without simulator/model installation: `python tools/preview_v3_report.py docs/evidence/random-v3-preview.json`. [Complete portable rows](evidence/random-v3-preview.json) include selected orders, timings and roster/seat/seed/build/bring outcomes. No phone or external battle data is accepted.
