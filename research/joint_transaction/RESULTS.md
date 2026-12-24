# Exact transactional joint-native simulation: modest speed improvement

All 16 matched full seeded native trajectories (8 fresh synthetic games'
first move and first >=T3 move request) under two algorithms had identical
per-step fully serialized state digests, joint action order, request phases,
public transcript, terminal state, result, turns and native choose totals
185 vs 185. Date.now was held fixed to exclude wall-clock annotation from
native state comparisons; performance.now wall timings were not fixed.
73 successful joint transactions, 31 exact-phase fallback steps, zero
rejected tentative probes.

Six directed cases: priority/Fake Out/Encore/repeat protection/Mega Z/
Trick Room, Commander passenger, forced double replacement, previous
Revival Blessing native-menu exception and two pre-submitted opposing
commands refused without reading out or mutating hidden actions. Actual
native replacement enumerator still proves Revival's correct bench choice;
the old continuation path remains explicitly unsupported there. No
actual external game or protected live/tournament source entered.

| 16 matched continuations | Exact rank-prefix | Joint transaction |
|---|---:|---:|
| Native Battle.choose | 185 | 185 |
| Native clone calls (excluding initial root clone) | 185 | 112 |
| Combined clone wall | 574 ms | 365 ms |
| Combined timed step wall | 2,144 ms | 1,991 ms |
| Median step wall | 134 ms | 115 ms |
| p95 step wall | 267 ms | 254 ms |
| Full wall including state/memory checks | 2,445 ms | 2,358 ms |
| Median sampled peak heap growth | 27.56 MB | 28.67 MB |
| p95 sampled peak heap growth | 33.09 MB | 33.28 MB |

Native clone count decreased 39.5%, but total actual timed throughput gain
only about 1.08×; full checked wall about 1.04×. Memory savings were
**not** demonstrated. Explicit GC before each matched run, coarse process
heap/RSS high-water samples at native phase boundaries (not exact peak
allocation); runtime and GC variance remain. More aggressive mutation of
the same native trajectory is not justified by this proof.

Node 24.24.0, AMD EPYC 7763 single pinned CPU, native old audited
362d397 revision. This verifies equivalence to that original runtime's
behavior, not correctness of later-discovered distinct native Commander
mechanics. Future migrated reference requires parity re-verification.
No frozen prior study, actor, strategic confidence gate or stable UI
changed. Reproduce via taskset -c 3 node --expose-gc
research/joint_transaction/benchmark.cjs. Raw exact evidence in
evidence.json.gz.
