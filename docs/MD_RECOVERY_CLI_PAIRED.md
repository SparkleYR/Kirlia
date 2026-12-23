# Shipped standalone arena paired controller validation

This second study measures the actual local `offline_arena.run(parse(...))` entry path, with its shipped process/controller startup, public-rule backup, actor journal, native replacement handling and saved replay, rather than a separately implemented match loop. It is offline simulated practice only. No connected state, external games, new training or private trace publication.

**Result:** 144/144 complete scheduled matches, all independently replay verified, zero failed or unconfirmed attempts. The actual actor-first controller delivered a useful early incumbent and completed substantive refinement, but its two extra wins over actor-only do **not** establish that the costlier search is a consistently stronger default. Preserve the distinction between a working offline actor, experimental verification and general competitive skill. No retraining is justified here.

## Complete native outcomes

| Focus seat / arm | Public rule | Shipped actor | Actor-first |
|---|---:|---:|---:|
| Trainer, practice squad (24 cells) | 13/24 | **23/24** | 21/24 |
| Opponent, public source squad (24 cells) | 11/24 | 13/24 | **17/24** |
| Combined roles (48 cells) | 24/48 | 36/48 | 38/48 |

All 144 cells reached a win or loss; no draws. There are 116 distinct public transcript digests, including the 24 duplicate rule-mode matches deliberately executed from both role perspectives. Every initial bring command matched across roles and modes for the same roster/seed. The parent and independent replay checked exact native command legality for **both** seats, including waiting and replacement phases. No replay required neural weights.

| Paired contrast | Paired better / worse / unchanged | Win-rate delta | Roster-cluster descriptive 95% interval | Event-cluster interval |
|---|---:|---:|---:|---:|
| Actor vs rule, combined | 15 / 3 / 30 | +25.00 pp | [+12.50,+35.42] | [+12.50,+33.33] |
| Actor-first vs rule, combined | 15 / 1 / 32 | +29.17 pp | [+18.75,+39.58] | [+21.15,+40.91] |
| Actor-first vs actor, Trainer | 0 / 2 / 22 | −8.33 pp | [−20.83,0] | [−18.18,0] |
| Actor-first vs actor, source roster | 6 / 2 / 16 | +16.67 pp | [−4.17,+37.50] | [−3.85,+45.45] |
| Actor-first vs actor, combined | 6 / 4 / 38 | **+4.17 pp** | **[−8.33,+16.67]** | **[−7.14,+20.45]** |

Resampled clusters are 12 distinct rosters and five source events (20,000 seeded cluster resamples), not 48 independent tournaments. Actor-only improves the practice squad by 10/24 paired outcomes over its rule baseline and the source squad by 2/24 net, whereas adding search reverses its own-squad advantage slightly. The combined actor-first gain is only two games and is uncertain under both clustering schemes. The doubled rule baseline necessarily has 50% focus wins; compare the actual paired role-specific outcomes, not its aggregate as a skill score.

Combined role wins per core (four per arm; duplicated rule perspective has two focus wins for every core):

| Public core | Rule | Actor | Actor-first |
|---|---:|---:|---:|
| Rain | 2 | 2 | 3 |
| Sun | 2 | 4 | 4 |
| Snow | 2 | 4 | 3 |
| Commander | 2 | 4 | 4 |
| Trick Room | 2 | 2 | 3 |
| Tailwind | 2 | 3 | 3 |
| Screens | 2 | 3 | 3 |
| Sand | 2 | 2 | 4 |
| Redirection | 2 | 3 | 4 |
| Priority | 2 | 4 | 3 |
| Setup | 2 | 2 | 2 |
| Defense | 2 | 3 | 2 |

Across the two predeclared bring orders (24 matched role-cells each), rule won 12 and 12, actor 19 and 17, and actor-first 18 and 20. The directions of difference are not uniform across the two orders.

## Actual decision availability, startup and computational cost

| Shipped measurement | Public actor | Actor-first |
|---|---:|---:|
| Focus move requests | 250 | 249 |
| On-time first computed decisions | 235 | 242 |
| Generic public-rule backup | 15/250 (6.0%) | 7/249 (2.81%) |
| Generic misses with zero counted native choices | 0 | 2 |
| Longest contiguous generic-miss run | 6 | 1 |
| Hard clock expiry / controller returned after 3s | 0 / 0 | 6 / 6 |
| First valid median / p95, ms (conditional on computed) | 141 / 618 | 148 / 570 |
| Final controller median / p95, ms (all requests) | 132 / 593 | 890 / 2,832 |
| Counted native choices | 500 | 13,167 (11 cutoff lower bounds) |
| Completed verified comparison / changed from early actor | 0 / 0 | 205 / 130 |
| Cold-start setup median / p95, ms | 1,544 / 5,013 | 3,860 / 5,561 |
| Entire run wall median / p95, ms | 4,857 / 11,927 | 10,826 / 19,611 |
| Fresh process-tree CPU median / p95, ms | 4,996 / 14,075 | 9,595 / 17,097 |

The rule comparator itself had 236 focus move requests across the role-labelled cells; there is **no per-move timer** in that frozen path. Its whole-run wall median/p95 was 1,957/3,795 ms, fresh process-tree CPU 2,195/3,695 ms. An arena post-validation return timer is also unavailable in all three models. The actor's measured final-controller return includes the actual caller's legal-menu and projection work, not the unmeasured later arena check. Spot comparisons of full game wall cannot isolate decision cost because trajectory and turn count vary; print output was suppressed on the measured run, while the separate CLI replay printed and verified the transcript. The total waited process-tree CPU over 48 games was about 112.4 s rule, 289.6 s actor, 520.7 s actor-first, excluding the separately timed replay processes. Startups were paid for every fresh game rather than amortized or hidden outside the reported match wall.

Actor-first issued 247/249 actor jobs and 217 verifier jobs; all 250 actor-only jobs dispatched. Actor-only generic misses were all observed after a worker completion with two counted native choices, without any accepted mapped actor recommendation. The available journal does not identify why that completed job yielded no accepted mapping; do not misclassify these as startup timeouts. Of the seven actor-first misses, four likewise completed with two counted choices; one dispatched and timed out after two, and two timed out before actor dispatch with zero counted choices. All 22 generic misses between these modes used the public-rule backup; no first-legal fallback. Ten actor-first moves observed cold actor recreation; none in actor-only. Actor-first retained the public actor after unsuccessful/unsupported refinement, and 11 decisions stopped the secondary work early. The root-construction count also explains the actor-only 500 native choices (two per move), not 500 search evaluations. Relative to the actor-first shared cap, the archived 13,167 native choices are a lower bound where retirement occurred mid-task.

The role-specific first-valid p95 differs: Trainer actor 724→476 ms, source-actor 450→1,006 ms. The combined p95 does not guarantee every seat a latency improvement. Among actor-first decisions, 205 finished a complete matched grid, 12 retained the actor after submitted comparison, 13 forecast unavailable, 8 incompatible forecast, 3 no verification budget, 1 unsupported verification boundary and 7 actor unavailable. Forecast-phase median/p95 24/80 ms on 238 observed entries; verifier-phase 727/2,131 ms on 217 submitted entries. A completed grid can reject refinement; the 130 actual command changes do not independently prove those changes improved game outcome.

**Interpretation:** both neural modes show a substantial paired improvement over this simple rule policy on the full 144-cell campaign, with every legal fallback included, but the evidence does not support promoting costly verification over the fast public actor. In particular, its performance with the user's practice six decreased rather than increased. Keep actor-first experimental and preserve the legal early incumbent. The stronger independent-search/defensive-controller comparisons elsewhere are a separate question; this actual CLI replication tests a scripted rule opponent and cannot establish general tournament or ladder strength.

The [complete gzipped evidence](evidence/recovery-cli-paired-v1.json.gz) is 109,492 bytes (SHA-256 `1ed035637b0868f5929a8cc2b1763ec8dfd6b619016ee12d0cd56cc50b1402fb`). It preserves the 144 validated terminal summaries and 288 attempt events, with a pre-outcome 114-file source/asset contract; all hashes rechecked unchanged after completion. No temporary private replay directory remained. Four targeted schedule/argument/journal controls passed locally; the strict complete-grid report and portable archive validation are reproducible below. Cross-platform CI is separate from these Linux timings.

## Frozen design

Use the 12 designated core registrations in the sealed `md-recovery-panel-v1` public tournament panel, two new seeds **57501 and 57529**, both controller roles (public practice squad is Trainer/p1; public source roster is opponent/p2), and three actual shipped modes: `--self-play` public-rule on both sides; `--self-play --actor --bot-side ROLE`; and `--self-play --actor-first --bot-side ROLE --models ... --database ...`. The actor is always compared to the same rule-policy reference, not a tournament player. The two predeclared core-preserving brings alternate by roster/seed, identical for every controller and role; the trainer retains its actual stock preview. The primary matrix is **12×2×2×3 = 144 complete native games**, including all generic fallbacks. Public-rule mode has no bot-side flag, so the role-labelled baseline intentionally runs the exact same deterministic game twice for the two perspectives; these are not independent observations. Aggregate score across both baseline roles is necessarily 50% and should not be mistaken for a skill estimate. Role-stratified paired differences are the main comparison. Both arms use the same frozen actor; only actor-first adds bounded verification.

Every primary game starts in a fresh Node process and invokes the actual shipped `run` controller startup path without injection. The active actor follows the shipped **3,000 ms** hard acceptance deadline and **480 native-choice** shared ceiling. Each saved terminal record is immediately independently replayed in a separate invocation of the actual `node tools/offline_arena.cjs --replay`, which validates both seats' native commands and the exact public transcript/report fingerprint. Every scheduled cell must have a terminal verified row; a process failure remains an explicit unconfirmed attempt, never an inferred loss or a dropped game. Resume continues missing cells under the same pre-outcome contract/source hashes. Native games take place in a local simulator with reconstructed public registrations; reported placements do not verify human opponents or exact hidden stats.

Time and CPU are explicitly separated: only the shipped actor journal measures first valid and final controller latency, native-choice use, cutoff, worker dispatch/readiness/cold stages, generic fallback reason and completed verification. The frozen arena has no per-rule-move or after-legal-validation timer; those latencies are **unavailable**, not zero, and no timing instrumentation was inserted during the concurrent frozen campaign. Actual entire `run` wall, fresh process wall, setup, Node CPU and Linux waited process-tree CPU (Node plus reaped forecast children) are measured separately; fresh replay process wall/CPU is also recorded. Native-choice counts describe search `Battle.choose` work, not normal native action validation or complete-game transitions. A zero-native actor-only decision can be perfectly valid; zero-native generic misses are reported distinctly.

Paired descriptive intervals resample complete roster clusters and event clusters separately, with same role/seed/bring cells kept together. Roster and event selection was not random across all tournament entrants. No unlimited-time tactical sample or proxy score can establish competitive improvement. Do not promote actor-first unless actual deadline-constrained outcome/availability evidence warrants it.

## Reproduce

On the designated Linux CPU5 with the pinned simulator/catalogue and matching data-only M-D model bundle already installed:

```bash
taskset -c 5 env OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 \
  node tools/recovery_cli_paired.cjs --run MODELS DB out/recovery-cli-paired-v1
python tools/recovery_cli_paired_report.py out/recovery-cli-paired-v1
python tools/recovery_cli_paired_report.py docs/evidence/recovery-cli-paired-v1.json.gz
```

Use the same directory to resume interrupted work; source/panel/model hashes must still match the sealed contract. The reporter rejects incomplete grids by default; `--partial` is explicitly a progress view. The saved match is removed after independent verification; an interrupted match can leave a private file under ignored `out/`, never included in the portable evidence. The portable archive contains only sanitized terminal summaries, controller metadata, timing observations, command fingerprints, public opening IDs and attempt statuses. The process-tree CPU wrapper is Linux-specific; Windows/device performance requires separate measurements.

**Exact runtime reproduction:** read [the release snapshot instructions](MD_RECOVERY_RELEASE.md#reproduce-the-measured-programs-not-just-their-scores) before running fresh games or verifying current-source hashes. Reading the archived rows does not require replacing any source.
