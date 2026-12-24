# Full reserve identity coverage is cheap. Full native evaluation is not.

**Do not promote either replacement challenger.** On 38 mandatory replacement forks (30 one-slot, eight two-slot), stock, fixed-two and exhaustive-identity race each won **97/152** terminal continuations (63.8%). No switch changed. Post-hoc best menu choices won 107/152 under the scoring seeds; all ten additional wins were on hidden-identity boards. This is not achievable-policy performance. The matched native-legal incumbent was published on every fork before search; no generic fallback, illegal selection or decision over 3 s. This result is from simulated practice, not a live match.

| Measured per decision | Two identity exemplars | All legal identities |
|---|---:|---:|
| Legal first answer, median / p95 | 5.03 / 15.46 ms | 5.11 / 19.74 ms |
| Final answer, median / p95 | 7.57 / 1,533.12 ms | 10.46 / 2,692.23 ms |
| Total / max native command submissions | 339 / 110 | 355 / 122 |
| Forks with any native command | 8 / 38 | 8 / 38 |
| Completed native rollouts across all choices | 36 | 36 |
| Complete sampled builds for *every* identity, among 30 uncertain forks | 0 / 30 | 4 / 30 |
| At least one completed native paired comparison for *every* identity, on those same forks | 0 / 30 | 2 / 30 |
| Fully confirmed two-probe comparison across every identity, on those same forks | 0 / 30 | 0 / 30 |

Joint identity space (one, three, or six legal completions) could be enumerated and contained the actual four on 38/38. This is mechanically useful, but it doesn't reconstruct source-supported builds or establish an alternative's win probability. Exhaustive allocation incurred two soft stops before the 3 s deadline; no independent external deadline miss. Both arms kept the same legal choices and 16/32 conditional outcomes on already-known-four forks and 81/120 on uncertain-fours. Filtering based on donor support never turned an unobserved combination into an impossibility. All branch ratings are conditional on sampled builds; unrestricted unexplored-build delta stays [−1,+1].

The empirical bottleneck: **18 of 38** needed simultaneous replacements for both players. This was verified from the offline true native menu after the first run; neither arm had an opponent replacement policy for that phase. **Six of 38** exposed a concrete *research adapter* restriction: two own KOs but only one surviving reserve produce two native legal arrangements (`switch N, pass` and `pass, switch N`); the adapter demanded a new Pokémon for each forced slot. It abstained instead of issuing an illegal choice; the stock answer remained legal. Two others stopped for pending Mega, four for lack of full native build support, four known-four forks failed the member-uncertainty screen. Total legal identities, constructed worlds, actually paired identities, visited styles, and uncertainty/conflict are deliberately separate. Numeric build support cannot create missing bring evidence.

**Scope and uncertainty:** 32/32 native source games (eight new manufactured groups, two distinct seeds/bring styles and both seats), 38 decision forks and complete matched four-seed native outcomes including abstentions. All eight roster deltas are exactly zero because no command changed (15/16, 8/16, 0/24, 16/16, 12/32, 16/16, 14/16 and 16/16 under every arm). No positive estimate of general strategic gain or meaningful population confidence interval. These team combinations are synthetic; their individual sets are registered. Timing on two single-core shards, one worker per arm. Separate warmup 1.82–2.14s, not charged repeatedly. No actor retraining, deployment or UI modification.

```sh
node --test research/outer_replacement/controls.test.cjs
node research/outer_replacement/trial.cjs --verify research/outer_replacement/first-0.json.gz research/outer_replacement/first-1.json.gz
node research/outer_replacement/score.cjs research/outer_replacement/first-0.json.gz research/outer_replacement/first-1.json.gz
node research/outer_replacement/diagnose.cjs research/outer_replacement/first-0.json.gz research/outer_replacement/first-1.json.gz
# New non-overwriting replications; optionally assign a separate CPU to each shell:
node research/outer_replacement/trial.cjs out/new-outer-0.json.gz 0 2
node research/outer_replacement/trial.cjs out/new-outer-1.json.gz 1 2
```

Native M-D runtime and research dependencies as in backline audit. Frozen before the first outcomes: 8dd5c2c. `first-0.json.gz`, `first-1.json.gz`, `summary.json`, `diagnosis.json` preserve first attempts. A fix to map vacated slots or a simultaneous public reply portfolio needs separate validation; these retrospective findings are not deployment evidence.
