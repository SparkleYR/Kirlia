# Preview plan race: completed development results

**Do not promote.** Complete-game preview racing is a useful experiment, but the present evidence establishes only a narrow improvement in this simulated development panel, not reliable team selection across esports opponents. Keep the stock preview and existing trainer untouched.

The two frozen campaigns ran on Linux x86-64, Node v24.24.0, same single logical CPU4, pinned M-D native revision `362d3972f02ecc7a1cf69de7d4415e37754202df`. Both preview arms had the same maximum allotted decision deadline as the stock anchor; the stock implementation does not artificially spend its unused time. Every real game used the same native full-game continuation heuristic within a matched version, with actual truth sets/spreads inaccessible to the preview request. One fresh native replay independently verified each distinct successful public transcript.

## Outcomes

| Version | Successful paired cells (of 24) | Stock | 3s race | 18s race | 18s selection changes |
|---|---:|---:|---:|---:|---:|
| Original frozen first attempt | 22 | 14/22 (63.6%) | 14/22 | 16/22 (72.7%) | 8/22 |
| Corrected full same-grid replication | 24 | 16/24 (66.7%) | 16/24 | 18/24 (75.0%) | 10/24 |

Original failures are not scored as victories, omitted without acknowledgement, or overwritten: two sun actual-match cells failed on the native Blaze callback while asking for a stat outside a move context. Earlier hypothesis workers also had errors for that reason. The corrected run changes to a deliberately unmodified own offensive-stat proxy plus a conditional native starter-type low-HP factor. It therefore has a distinct source lock and all 24 cells were rerun. The new score proxy differs from the original for some other known modifiers as well; not every action is expected to equal the original. Native game resolution always used the original M-D battle mechanics. Seven native controls passed, including real Blaze/Torrent/Overgrow/Swarm move-context hooks and the original sun matchup in both physical seats. Independent saved-transcript replay: **30/30** original distinct completed games and **34/34** corrected distinct games.

Corrected 18s gain is +2 wins, no negative paired outcome, +8.33 percentage points. Both changed wins are from the **same** general team's matchup against Commander, at the same predeclared seed/order in the two physical seats. It is encouraging that the same pair changed in both policy versions, but reused data is not a second independent holdout. The descriptive six-focal-roster cluster-bootstrap interval is **0 to +25pp**, not a claim of confidence across unrelated tournament fields; teams recur across both roles, and only three source events are represented. No evidence of general superiority.

| Actual opposing archetype | Corrected stock wins | 18s racer wins | changed previews |
|---|---:|---:|---:|
| Commander | 2/4 | 4/4 | 2 |
| Trick Room | 0/4 | 0/4 | 2 |
| Rain | 4/4 | 4/4 | 2 |
| Sun | 4/4 | 4/4 | 2 |
| Priority/terrain | 4/4 | 4/4 | 2 |
| General | 2/4 | 2/4 | 0 |

In particular, the full-game racing method did **not** solve Trick Room. Five of the six tested archetype families show no outcome change; four of those five nevertheless had changed previews. The earlier training corpus contains 1,537 earlier group-purged registrations, and the six later development groups are distinct exact six/provider identities. The source collection itself had already been inspected; the results do not constitute a fresh external ladder test. The archive lacks exact points, and the continuation styles are not the strongest actor-assisted search.

## Deadline availability: corrected campaign

| Metric | 3s clock | 18s clock |
|---|---:|---:|
| valid stock anchor computed p50/p95 | 4.57/15.61 ms | 5.07/28.87 ms |
| Logical decision p50/p95 | 3,000/3,010 ms | 6,323/9,770 ms |
| Actual return incl. worker teardown p50/p95 | 3,110/3,499 ms | 6,330/9,834 ms |
| Actual result returned over budget | 24/24 | 0/24 |
| Completed screening blocks | 0/24 | 24/24 |
| Completed confirmation blocks | 0/24 | 18/24 |
| Gate-approved changes | 0/24 | 10/24 |
| Hypothetical completed games | 203 | 768 |
| Native root command transitions (lower bound) | 3,498 | 12,432 |

At three seconds the complete race is infeasible under this protocol. Every result was retained stock; 13 had explicit deadline flags, and the 11 remaining timer-originated stock fallbacks occurred within 20ms of the budget with no worker failure message. Importantly, the *returned promise* overshot the clock because worker shutdown was awaited. We deliberately report this, rather than mislabel rapid internal anchor computation as deadline-safe delivery. Eighteen seconds was sufficient for all full gates; six screens conservatively rejected a challenger, eight confirmations rejected a surviving challenger, ten confirmed a change. The decision-max/return-max were 10.223/10.316s.

The separate **unpromoted** progressive controller addresses that delivery design: publishes stock immediately, accepts only fully completed valid results before the same revision's deadline, discards stale results, and never waits on teardown in the delivery stack. Four control tests passed. An explicitly selected already-observed accepted-case wiring control computed a real valid stock at **84ms** (cold) and delivered the native accepted refinement at **7.99s**. This is an adapter verification, not a rerun of the timing campaign or new competitive evidence.

## Next stronger evidence needed

Use a new external-source event/registration split, verified full point spreads or explicit uncertainty, multiple independent high-level *continuation* policies (not only this heuristic), and more decision-sensitive opponents. Compare the same stronger actor/verified independent policy across both preview choices, and include options beyond this five-plan portfolio. A robust early plan is worthwhile only if it improves final game outcomes against different brings and sets; it should never suppress the immediately available valid stock fallback. Nothing here demonstrates parity with professional VGC, VGC-Bench or Oblivion.

Machine-readable metrics, source locks, native replay commands, original failure records and the corrected full records are in `evidence/`. `PROTOCOL.md` contains exact reproduction instructions. All artifacts describe local synthetic games only.
