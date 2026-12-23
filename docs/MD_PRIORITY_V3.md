# Priority allocation: native root decisions, not a “use Glide” rule

**Status: unresolved, challenger not promoted.** A Pokémon with 12% HP may contribute nothing if it chooses a strong normal-priority move. But the right alternative is a *joint* action: hitting the weak target first may allow the partner to attack elsewhere, or may run into Fake Out, Protect or immunity. Checking that some move labeled “priority” survived pruning does not test that allocation.

The experimental verifier first returns exactly the ordinary lean planner's progressive, legal incumbents. If a low-HP opportunity exists, it proposes at most two more native legal combinations, prioritizing a low-HP attacker's damaging priority move into a vulnerable target **while the partner attacks a different target**. It compares these against the incumbent in every projected world under the same bounded joint reply grid. Reply slots can include a fresh Fake Out into the endangered attacker, a Protect on the weak target, a switch plus attack or a coordinated two-attack line; at most five are simulated, not all options or human probabilities. Grassy Glide does not qualify outside Grassy Terrain, known teamwide priority blockers/grounded Psychic Terrain and type immunity suppress the proposal, and native resolution determines whether conditional moves such as Sucker Punch actually work. The screening rule is not a complete authority on exceptions such as ability suppression. A partial comparison never publishes. Root hydration and transitions share the lean action's same 480-native-choice cap, and the parent discards late incumbents. No connected service, phone, default policy or neural weights are changed. Do not use the experimental verifier as a live advisor.

## Controlled positions

Eight closed, hand-designed **open-sheet** native positions; one assumed world each; 3,000-ms cutoff and 480 native choices for each arm. Compare each selected action using both native seat assignments, six previously unused evaluation seeds and three opposing continuation styles, including first-turn guard/attack or an eligible flinch under the specified reply rule. Both compared actions get the same opponent commands and RNG; no side's move is revealed to the other before selection. The eight root selections per arm were made in canonical seat orientation and mapped into both mirrored held battles; this is **not** sixteen independent planner timing samples. Separate action sensitivity probes, disjoint from planning and evaluation seeds, demonstrated differing final outcomes in 14/16 seat/boards. The other two seat/boards are not evidence that a game was already won.

| Synthetic condition | Lean wins / 12 | Verifier wins / 12 |
|---|---:|---:|
| Grassy Terrain, incoming Fake Out + low-HP Mega Froslass | 8 | 8 |
| Grassy Terrain, opponent's Fake Out already spent | 0 | 0 |
| Terrain replaced by Psychic Terrain | 12 | 12 |
| Last Trick Room turn, Aqua Jet option | 6 | 6 |
| Opposing Tailwind, Extreme Speed option | 10 | 10 |
| Conditional Sucker Punch vs Protect/recovery | 12 | 12 |
| Teamwide priority denial | 12 | 12 |
| No emergency control | 0 | 0 |
| **Total** | **60/96** | **60/96** |

Both arms selected a legal answer on time in **8/8**. Five full allocation comparisons completed. **1/8** selected joint actions changed (the Tailwind board: split the partner's target); **0/96** paired final outcomes changed, including **0/84** from independently sensitive seat/boards. Median/p95 return: **574/1,205 ms** lean, **810/1,026 ms** verifier; median/p95 first computed answer: **114/177** vs **124/197 ms**. Eight timings per arm; p95 is the maximum and should not be read as a tail-latency gain. Native choices observed: **496→650**. The empirical case-cluster win difference is zero for all eight cases; repeated seeds are not independent teams. This is evidence against adding this extra work by default, not equivalence on all teams.

The fresh and spent Fake Out rows are deliberately different constructed positions, not a one-factor causal ablation. In particular the lab Rillaboom has Protect available: these are **not reconstructions of a particular submitted battle or its Assault Vest set**, and the results do not settle that game's winning line. No prospective fit to held outcomes or retraining.

## Reproduce

With the pinned M-D simulator installed, from repository root:

```powershell
node tools/priority_v3_trial.cjs | Set-Content -Encoding ascii out/priority-v3.json
python tools/priority_v3_report.py out/priority-v3.json
node --test tests/js/priority-v3.test.cjs
python tools/priority_v3_report.py docs/evidence/priority-allocation-v3.json
```

The last command is a standard-library-only inspection of the archived complete experiment. Reports reject missing seeds or partial cells rather than silently improving either arm. The policies speculate only in local simulation. The deadlines, caps, cases, seed lists, forced-replacement rule, proposal and reply allocation are in the trial scripts.

## Independent ranked-composition replication

On the [four seeded, publicly posted rated M-D compositions](MD_RANDOM_PANEL_V3.md), generate actual native games before looking at either candidate action, using heuristic/defensive/aggressive styles and the registered practice four 3614. For each roster/seat, search in fixed seed order for the first real move request with a living non-Fake-Out priority user at ≤35% HP and any opposing active at ≤40%; if absent in six starts, use the nearest such request by total excess HP and mark the miss. No HP editing, custom injected position, shared player trajectory or outcome-based selection. Only **3/8** boards met both thresholds; the other five are availability/negative controls. Publicly projected game information goes through the same three-world forecast path, warmed workers, 3,000-ms acceptance and 480-choice ceilings. No true opposing sheet or later battle log goes into the candidate policy. Scores are six new seeded, complete native continuations *after each of the two selected root actions*, not tournament records or entire games played by these policies.

| Eight decisions / 48 held continuations | Lean | Verifier |
|---|---:|---:|
| Wins | 23/48 | 23/48 |
| Computed recommendations | 8/8 | 8/8 |
| Clock expiries; earlier recommendations retained | 6/8 | 5/8 |
| First valid median / p95 | 643 / 2,147 ms | 654 / 1,112 ms |
| Total returned median / p95 | 3,002 / 3,102 ms | 3,002 / 3,118 ms |
| Observed native choices (lower-bound counts) | 924 (6) | 954 (5) |

Wins by roster, lean/verification out of 12: **0/0, 11/11, 0/0, 12/12**. No held paired outcome changed. Four-cluster descriptive paired bootstrap: [0,0] percentage points, which only describes this observed sample; it does not establish equivalence. **0/8** extra verification stages published. On the **3/8 decisions that differed**, the two runs stopped at *different earlier stages of the same lean algorithm*. Such differences must not be credited to tactical intelligence. Native board eligibility is necessary, not sufficient: the public sampler must model a usable opportunity, and the base policy must complete with enough clock and budget left for a fair comparison. This implementation adds work too late to be a convincing fix at this deadline. A better next experiment is to substitute one opportunity-aware candidate in the *first* common search batch while holding expansions constant.

Rebuild the sealed panel as documented in the ranked-composition study; then, using the matching local M-D model bundle:

```powershell
node tools/priority_v3_ladder.cjs out/engine/md/audit-v2/validated/models out/champions-md.db out/random-v3-panel.json | Set-Content -Encoding ascii out/new-priority-ladder.json
python tools/priority_v3_report.py docs/evidence/priority-allocation-ladder-v3.json
```

**Exhaustive reply check.** Against the *same baseline own action* on each of the eight controlled boards, evaluate every usable native opponent command under two other seeds (634 total reply/seed transitions). Both five-reply portfolios contained the exact worst realized response by immediate KOs, then fractional HP loss, in **11/16** board-seeds and represented the maximum KO count in **13/16**. Neither was strictly better on exact coverage on any individual board-seed. This includes nontriggering boards to diagnose the reply generator independently of whether the after-lean pass would run. It does not imply identical replies or long-term strength. `node tools/priority_v3_retention.cjs docs/evidence/priority-allocation-v3.json` reproduces the [control rows](evidence/priority-reply-retention-v3.json).
