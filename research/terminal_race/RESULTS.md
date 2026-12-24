# First development result: do not promote

All 64 predeclared first attempts completed and passed deterministic native
replay. No held-out tournament games were consumed after this pilot.

| Result (32 matches per arm) | Frozen public actor | Actor + terminal racer |
|---|---:|---:|
| Wins | 16/32 | 16/32 |
| vs actor reference | 12/16 | 12/16 |
| vs bounded independent reference | 4/16 | 4/16 |
| Focal moves | 172 | 172 |
| Generic fallback | 0 | 0 |
| 3s parent deadline breach | 0 | 0 |
| First valid median | 88 ms | 84 ms |
| First valid p95 | 341 ms | 326 ms |
| Final median | 89 ms | 142 ms |
| Final p95 | 341 ms | 1,397 ms |
| Max final | 662 ms | 2,258 ms |
| Recorded combined native chooses | 344 | 2,700 |

Per-roster wins were 4/8, 6/8, 4/8 and 2/8 in both arms. All 32 pairs
retained the same winner; all four roster-level contrasts are zero (the
descriptive bootstrap interval [0,0] reflects the absence of treated choices,
not evidence of statistical equivalence). Zero action changes means this
campaign cannot establish any strategic benefit.

Of 172 focal racer decisions, 128 were outside the fully accounted late
material gate, 6 lacked sufficient source-supported opponent hypotheses,
2 had no eligible common alternatives, and 36 completed every paired
terminal cell. Of 648 simulated continuations, 646 reached observed terminal
results; 2 remained explicitly unresolved. No partial grid was accepted.
Twenty-six of 36 grids had identical terminal outcomes for every candidate
in every world/style cell. Ten had at least one alternative with a better
terminal outcome in at least one cell, but none met the predeclared robust
two-world dominance gate. The extra computation was real, but in these
games improved neither strategy nor reliability over the already available
actor. No threshold was changed after inspecting the results.

The safety and availability controls passed (five deterministic tests,
including a genuinely decision-sensitive native priority witness and a
hidden-world permutation control). The strategic pilot gate failed. Keep
the frozen actor and published practice UI unchanged. Do not spend the
sealed evaluation panel or claim expert-level play from the controlled
priority example.

## What the evidence now says

This is distinct from a shallow heuristic classifier: full terminal game
outcomes are affordable in these small sampled worlds. The obstacle here is
selecting **decision-sensitive supported positions**, and reconciling
divergent terminal outcomes over opponent responses/hidden builds without
inventing well-calibrated action probabilities from registration frequencies.
Blindly loosening the dominance gate would not solve that problem.

The next developmental experiment should prospectively select public
ambiguous candidate disagreements in multiple fresh early/midgame and
endgame boards before seeing the actual hidden sets or subsequent actions.
Only a separate evaluator should replay actual full native continuations
with both candidates, paired seeds and independently strong continuation
policies. This estimates real *counterfactual opportunity* and identifies
candidate-pruning failures. Public executed-action protocol samples, if
appropriately verified and source-tagged, can help measure response-style
coverage, but do not prove hidden simultaneous choices or strongest moves.
Calibrate any probabilistic rollout weighting or learned terminal advantage
on disjoint development events/policies and evaluate the resulting fixed
decision threshold once on genuinely untouched event/roster/player groups.

Raw game rows, source-backed scenarios and timing decisions are in
dev-evidence.json.gz. They contain local synthesized rosters and public
sampled assumptions, not actual hidden competitive game data. The pilot
used Node v24.24.0, AMD EPYC 7763 host, separate pinned logical CPUs 0–3;
wall timings are not device guarantees.
