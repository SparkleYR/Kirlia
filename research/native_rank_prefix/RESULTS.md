# Rank-prefix native validation: exact parity, faster simulation

Isolated native MD 1.3.0, AMD EPYC 7763, Node v24.24.0, one pinned CPU.
Eight fresh local synthetic matches and the directed controls ran to
completion. All **420/420** per-decision comparisons were identical
including legal command or exact unsupported native-menu exception. No
query changed the current native snapshot or PRNG state. The existing
policy's full generated move/target/Mega/bench menu semantics are checked
before direct native Side.choose validation; no higher-ranked legal move
was skipped.

| Measurement | Full enumeration | Exact rank-prefix |
|---|---:|---:|
| Ordinary move comparisons | 324 | 324 |
| Native side validation probes (ordinary) | 23,037 | 324 |
| Median ordinary choice | 10.36 ms | 5.50 ms |
| p95 ordinary choice | 35.48 ms | 16.91 ms |
| All comparisons median (incl fallback) | 9.16 ms | 4.90 ms |
| All comparisons p95 | 30.24 ms | 15.86 ms |
| All comparisons combined wall time | 4,761 ms | 2,467 ms |
| Matched complete rollouts | 16 | 16 |
| Rollout median | 220 ms | 144 ms |
| Rollout p95 | 635 ms | 332 ms |
| Rollout combined wall time | 4,116 ms | 2,679 ms |

All **16/16** matched seeded full-game continuations had byte-identical
phase/command streams, transcript hashes, terminal outcomes and native
transition counts. Whole-rollout descriptive throughput improved 1.54×.
Ordinary move validation was direct in every tested instance; 96 forced
replacement/special cases used the original exhaustive routine.

Directed controls include Grassy Glide/Fake Out priority, observed
Encore lock, repeated Protect, Trick Room/paralysis, Mega Garchomp Z,
Commander occupied slot and a genuine Revival Blessing replacement.
The old continuation implementation cannot generate the revived
fainted bench choice and throws its existing native no-legal-choice
exception; the new implementation preserves that identical exception
(three styles). The separate existing actual arenaLegal routine correctly
enumerates its native legal switch; it remains unchanged. This equivalence
experiment explicitly does **not** fix the unsupported continuation
Revival menu. No tests/exception paths softened or omitted.

Reproduce by running node research/native_rank_prefix/benchmark.cjs, e.g.
taskset -c 3 on Linux with the pinned native simulator. Raw measurements in
benchmark.json.gz. This is a performance mechanism, not evidence of higher
battle win rates. Keep actual release and previous frozen strategy pilots
unchanged until a prospectively tested policy consumes the recovered time.
