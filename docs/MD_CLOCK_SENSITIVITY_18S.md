# Kirlia: final 18-second deadline sensitivity

Offline synthetic practice/review study. Separate preregistered 18 s experiment, not additional independent roster units for the 5 s experiment. Same six synthetic rosters, seed 62311, two seat assignments, five policies, fixed defensive opponent, 8192 Battle.choose ceiling and production seconds_remaining=18. No pooling.

Contract SHA-256: `05d60cf02a2f855387baddd7521ba2629c4ad49e4fd149025ce90e60949bf64c`. Baseline: `452e6148858a842d372a2b5a23662c125fcffe17`.

The complete synthetic per-game and decision-level [numeric evidence and decoder](evidence/README.md) reproduce the sealed reporter summaries, including paired intervals, node and timing denominators, without including raw actions or private traces.

### 18-second hard cutoff

All 60 of 60 registered games completed. The table credits only the actual simulated outcome, including fallback decisions. Latencies are host seconds; first-valid latency is conditional on having a legal incumbent.

| Arm | Wins/games | On-time incumbent | Shared fallback | Clock expired¹ | First valid median / p95 | Final return median / p95 | Choose calls median / p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| actor | 6/12 | 70/78 | 8/78 | 0/78 | 0.21 / 0.62 | 0.20 / 0.59 | 2 / 2 |
| search-only | 2/12 | 74/126 | 52/126 | 52/126 | 3.63 / 14.74 | 10.69 / 18.21 | 876 / 2386 |
| combined | 3/12 | 71/123 | 52/123 | 52/123 | 3.61 / 15.95 | 11.82 / 18.11 | 852 / 2585.4 |
| independent | 7/12 | 105/113 | 8/113 | 2/113 | 0.53 / 1.87 | 0.52 / 2.69 | 32 / 46.4 |
| staged | 6/12 | 123/135 | 12/135 | 0/135 | 0.13 / 0.79 | 2.57 / 6.43 | 390 / 390 |

¹ Reaching the clock can still preserve a legal incumbent already sent to the parent; it is not synonymous with falling back. Choose counts include the shared counter sampled when the parent observed the cutoff. They do not measure serialization/damage evaluation; scheduler lag or work between snapshot and termination can affect them.

| New roster (two seats each) | Actor | Search only | Combined | Independent | Staged |
|---|---:|---:|---:|---:|---:|
| commander-clock-2 | 0/2 | 0/2 | 0/2 | 0/2 | 0/2 |
| rain-clock-2 | 0/2 | 0/2 | 0/2 | 0/2 | 2/2 |
| redirection-clock-2 | 2/2 | 1/2 | 2/2 | 2/2 | 2/2 |
| snow-clock-2 | 2/2 | 0/2 | 1/2 | 2/2 | 0/2 |
| tailwind-clock-2 | 2/2 | 1/2 | 0/2 | 2/2 | 2/2 |
| trick-room-clock-2 | 0/2 | 0/2 | 0/2 | 1/2 | 0/2 |

- staged minus combined: +25.0 percentage points (95% descriptive paired roster bootstrap -16.7 to +66.7; 6 roster units).
- actor minus staged: +0.0 percentage points (95% descriptive paired roster bootstrap -50.0 to +50.0; 6 roster units).
- independent minus staged: +8.3 percentage points (95% descriptive paired roster bootstrap -41.7 to +58.3; 6 roster units).

- combined: 71/123 final returns by deadline; on-time incumbents 71/123; chosen stages {'unreported': 52, 'stock-search': 71}.
- staged: 123/135 final returns by deadline; on-time incumbents 123/135; chosen stages {'refined': 123, 'unreported': 12}.
- Censored games and errors: 0. Defender shared fallbacks by arm: actor 6/78, search-only 42/126, combined 40/123, independent 6/113, staged 4/135.

### Comparison with the completed 5-second campaign

| Arm | 5 s wins/games | 18 s wins/games | 5 s on-time incumbent | 18 s on-time incumbent |
|---|---:|---:|---:|---:|
| actor | 6/12 | 6/12 | 70/78 | 70/78 |
| search-only | 2/12 | 2/12 | 33/151 | 74/126 |
| combined | 2/12 | 3/12 | 46/151 | 71/123 |
| independent | 8/12 | 7/12 | 104/110 | 105/113 |
| staged | 5/12 | 6/12 | 91/113 | 123/135 |

All paired contrasts within the 18 s campaign (percentage points; descriptive paired-roster bootstrap, not human win-rate inference):

- staged minus combined: +25.0 pp (95% interval -16.7, +66.7; n=6 roster units).
- actor minus combined: +25.0 pp (95% interval +0.0, +58.3; n=6 roster units).
- search-only minus combined: -8.3 pp (95% interval -33.3, +16.7; n=6 roster units).
- independent minus combined: +33.3 pp (95% interval +8.3, +66.7; n=6 roster units).
- actor minus staged: +0.0 pp (95% interval -50.0, +50.0; n=6 roster units).
- search-only minus staged: -33.3 pp (95% interval -66.7, -8.3; n=6 roster units).
- independent minus staged: +8.3 pp (95% interval -41.7, +58.3; n=6 roster units).
- search-only minus actor: -33.3 pp (95% interval -66.7, -8.3; n=6 roster units).
- independent minus actor: +8.3 pp (95% interval +0.0, +25.0; n=6 roster units).
- independent minus search-only: +41.7 pp (95% interval +16.7, +66.7; n=6 roster units).

### Defender fallback audit (18 s)

| Arm | Fallback/decisions | Recorded reasons | Underlying statuses of fallback decisions | invalid_input (all defender decisions) |
|---|---:|---|---|---:|
| actor | 6/78 | no_legal_incumbent: 6 | complete: 6 | 0 |
| search-only | 42/126 | no_legal_incumbent: 42 | complete: 42 | 0 |
| combined | 40/123 | no_legal_incumbent: 40 | complete: 40 | 0 |
| independent | 6/113 | no_legal_incumbent: 6 | complete: 6 | 0 |
| staged | 4/135 | no_legal_incumbent: 4 | complete: 4 | 0 |

The defensive opponent is clock-constrained too. Its fallbacks may change battle difficulty by arm; these outcomes do not isolate intrinsic policy strength at a constant-quality opponent. Invalid input is distinct from exceeding the clock.

### Startup, forecast and mapping timing (18 s)

Median / p95 seconds; n is the number with a recorded timing, not an imputed zero. Warm-up is separate from per-decision timing. A catalog load may occur during startup/restart but no catalog-only timer exists in these rows. No full phone capture or display measurement.

| Arm | Forecast warm-up | Policy warm-up | Reference warm-up | Python construction | Worker ready | Mapping |
|---|---|---|---|---|---|---|
| actor | 2.630 / 4.965 (n=12) | 1.956 / 4.796 (n=12) | 2.077 / 4.457 (n=12) | 0.025 / 0.115 (n=70) | 1.778 / 6.173 (n=70) | 0.000 / 0.001 (n=78) |
| search-only | 2.834 / 8.079 (n=12) | 2.271 / 5.103 (n=12) | 2.656 / 9.010 (n=12) | 0.018 / 0.148 (n=126) | 2.127 / 7.063 (n=123) | 0.000 / 0.000 (n=126) |
| combined | 2.836 / 5.846 (n=12) | 1.883 / 4.095 (n=12) | 1.909 / 4.428 (n=12) | 0.021 / 0.105 (n=123) | 2.332 / 3.737 (n=121) | 0.000 / 0.000 (n=123) |
| independent | 3.490 / 8.194 (n=12) | 2.508 / 2.976 (n=12) | 3.044 / 5.678 (n=12) | 0.020 / 0.107 (n=107) | 2.582 / 4.215 (n=106) | 0.000 / 0.001 (n=113) |
| staged | 3.233 / 5.392 (n=12) | 2.564 / 3.727 (n=12) | 2.778 / 8.439 (n=12) | 0.020 / 0.079 (n=123) | 2.564 / 3.902 (n=123) | 0.000 / 0.002 (n=135) |

### Interpretation and scope

Conditional first-valid latency excludes decisions with no valid incumbent; total return latency includes fallback. Actual Battle.choose counts omit other work and are lower-bound snapshots when interrupted. The 5 s and 18 s runs used the same roster units; neither is an independent replication of the other. Both use simulated defensive opposition, imperfect inferred opponent sets and host-specific warm-up/CPU conditions. Six roster units cannot establish general superiority. No retraining or deployment/default recommendation follows from these tables; require independently selected opponents, hardware/device validation, legality and stale-state checks before any promotion.

### Timing deviation and roster sensitivity

The 18 s Redirection seat-2 search-only game ran from 10:05:08 to 10:07:50 UTC on 2026-12-22. Brief development catalogue loads, preview ranking, unit tests and native one-hit checks overlapped; their output timestamps were 10:05:53–10:07:15 UTC. No other battle rollout was running. Absolute clock and full denominators were left intact; no game was discarded or replayed for this reason. The control below removes the entire Redirection block, from every arm, descriptively only; it does not replace the registered analysis.
- actor: 4/10 wins, 58/66 timely recommendations with the full roster removed.
- search-only: 1/10 wins, 66/104 timely recommendations with the full roster removed.
- combined: 1/10 wins, 62/98 timely recommendations with the full roster removed.
- independent: 5/10 wins, 85/93 timely recommendations with the full roster removed.
- staged: 4/10 wins, 98/110 timely recommendations with the full roster removed.


### Small development host-contention check

Separate from both held-out campaigns, three alternating development comparisons tested two concurrent decision jobs against serial execution under the 5 s cap: 6 serial and 6 concurrent decisions, all 12 with a legal incumbent and completed screen, none refined before cutoff and no shared fallback. Median time to first legal incumbent was 841.6 ms serial and 727.4 ms concurrent. The three pairwise medians (serial/concurrent) were 1673/654, 692/756 and 736/625 ms. Median observed choose calls at cutoff were 213.5/300, median overrun 3.8/7.6 ms and median worker retirement 29.8/35.6 ms.

One host, nine reported logical CPUs, no CPU pinning or load control, three paired development repetitions. The observed differences can reflect scheduling, startup or shared resource contention and do not establish a capacity, scaling, speedup or device-latency claim. These are descriptive host measurements, not independent held-out games. No tactical or concurrency default follows from this check.
